import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as cdk from "aws-cdk-lib";
import * as acm from "aws-cdk-lib/aws-certificatemanager";
import * as cloudfront from "aws-cdk-lib/aws-cloudfront";
import * as origins from "aws-cdk-lib/aws-cloudfront-origins";
import * as cloudwatch from "aws-cdk-lib/aws-cloudwatch";
import * as iam from "aws-cdk-lib/aws-iam";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as nodejs from "aws-cdk-lib/aws-lambda-nodejs";
import * as logs from "aws-cdk-lib/aws-logs";
import * as route53 from "aws-cdk-lib/aws-route53";
import * as targets from "aws-cdk-lib/aws-route53-targets";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as s3deploy from "aws-cdk-lib/aws-s3-deployment";
import * as wafv2 from "aws-cdk-lib/aws-wafv2";
import { Construct } from "constructs";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "../..");

function shQuote(value: string): string {
  if (process.platform === "win32") {
    return `"${value.replace(/"/g, '\\"')}"`;
  }
  return `'${value.replace(/'/g, "'\\''")}'`;
}

function loadCspScriptHashes(webDistDir: string): string[] {
  const manifestPath = join(webDistDir, "csp-hashes.json");
  if (!existsSync(manifestPath)) {
    return [];
  }
  const parsed = JSON.parse(readFileSync(manifestPath, "utf8")) as { scriptHashes?: unknown };
  if (!Array.isArray(parsed.scriptHashes)) {
    throw new Error(`Invalid csp-hashes.json format at ${manifestPath}`);
  }
  return parsed.scriptHashes.filter(
    (h): h is string => typeof h === "string" && /^'sha256-[A-Za-z0-9+/=]+'$/.test(h),
  );
}

export interface BoughtByPaloStackProps extends cdk.StackProps {
  domainName?: string;
  hostedZoneId?: string;
  skipWebAssetDeploy?: boolean;
  enableWaf?: boolean;
  apiReservedConcurrency?: number;
}

export class BoughtByPaloStack extends cdk.Stack {
  public readonly distribution: cloudfront.Distribution;
  public readonly siteBucket: s3.Bucket;
  public readonly accessLogsBucket: s3.Bucket;
  public readonly apiFunction: nodejs.NodejsFunction;

  constructor(scope: Construct, id: string, props: BoughtByPaloStackProps = {}) {
    super(scope, id, props);

    if (Boolean(props.domainName) !== Boolean(props.hostedZoneId)) {
      throw new Error("Both domainName and hostedZoneId must be provided together.");
    }
    if (
      props.domainName &&
      !/^(?!www\.)[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(props.domainName)
    ) {
      throw new Error(`Invalid apex domainName: ${props.domainName}`);
    }

    const hasCustomDomain = Boolean(props.domainName && props.hostedZoneId);
    if (hasCustomDomain && this.region && !cdk.Token.isUnresolved(this.region) && this.region !== "us-east-1") {
      throw new Error(`Custom domain ACM certificates for CloudFront must be created in us-east-1 (got ${this.region}).`);
    }

    const apiEntry = join(repoRoot, "apps/api/src/handler.ts");
    const webDistDir = join(repoRoot, "apps/web/dist");
    const lockFilePath = join(repoRoot, "pnpm-lock.yaml");
    const copyAssetsScript = join(repoRoot, "infra/scripts/copy-api-assets.mjs");

    // 1. Dedicated access logs bucket (CloudFront standard logging + S3 server access logs)
    this.accessLogsBucket = new s3.Bucket(this, "AccessLogsBucket", {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      objectOwnership: s3.ObjectOwnership.OBJECT_WRITER,
      removalPolicy: cdk.RemovalPolicy.RETAIN,
      lifecycleRules: [
        {
          id: "ExpireAccessLogs90d",
          expiration: cdk.Duration.days(90),
          abortIncompleteMultipartUploadAfter: cdk.Duration.days(7),
        },
      ],
    });

    // 2. Private S3 bucket (all public access blocked; CloudFront OAC reads objects)
    this.siteBucket = new s3.Bucket(this, "SiteBucket", {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      versioned: true,
      objectOwnership: s3.ObjectOwnership.BUCKET_OWNER_ENFORCED,
      serverAccessLogsBucket: this.accessLogsBucket,
      serverAccessLogsPrefix: "s3-access-logs/",
      removalPolicy: cdk.RemovalPolicy.RETAIN,
      autoDeleteObjects: false,
      lifecycleRules: [
        {
          id: "ExpireOldSiteVersions30d",
          noncurrentVersionExpiration: cdk.Duration.days(30),
          abortIncompleteMultipartUploadAfter: cdk.Duration.days(7),
        },
      ],
    });

    // 3. Explicit LogGroup + least-privilege IAM role (avoids deprecated logRetention wildcard Lambda)
    const apiLogGroup = new logs.LogGroup(this, "ApiFunctionLogGroup", {
      retention: logs.RetentionDays.TWO_WEEKS,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    const apiRole = new iam.Role(this, "ApiFunctionRole", {
      assumedBy: new iam.ServicePrincipal("lambda.amazonaws.com"),
      description: "Least-privilege execution role for boughtbypalo API Lambda",
    });
    apiLogGroup.grantWrite(apiRole);

    // 4. Dynamic OG + Live Badge + Status JSON Lambda (arm64, Node.js 22)
    this.apiFunction = new nodejs.NodejsFunction(this, "ApiFunction", {
      runtime: lambda.Runtime.NODEJS_22_X,
      architecture: lambda.Architecture.ARM_64,
      memorySize: 512,
      timeout: cdk.Duration.seconds(10),
      role: apiRole,
      logGroup: apiLogGroup,
      ...(props.apiReservedConcurrency !== undefined
        ? { reservedConcurrentExecutions: props.apiReservedConcurrency }
        : {}),
      entry: apiEntry,
      handler: "handler",
      depsLockFilePath: lockFilePath,
      projectRoot: repoRoot,
      bundling: {
        format: nodejs.OutputFormat.ESM,
        minify: true,
        target: "node22",
        externalModules: ["@takumi-rs/core", "takumi-js/wasm-url"],
        banner:
          'import { createRequire as __bCreateRequire } from "node:module"; const require = __bCreateRequire(import.meta.url);',
        commandHooks: {
          beforeBundling: () => [],
          beforeInstall: () => [],
          afterBundling: (_inputDir: string, outputDir: string) => [
            `node ${shQuote(copyAssetsScript)} ${shQuote(outputDir)}`,
          ],
        },
      },
    });

    // IAM-authenticated Function URL locked down behind CloudFront OAC
    const functionUrl = this.apiFunction.addFunctionUrl({
      authType: lambda.FunctionUrlAuthType.AWS_IAM,
    });

    // 5. CloudFront Functions (www redirect, clean-URL rewriting, /api/og query canonicalization)
    const urlRewriteFn = new cloudfront.Function(this, "UrlRewriteFunction", {
      runtime: cloudfront.FunctionRuntime.JS_2_0,
      code: cloudfront.FunctionCode.fromFile({
        filePath: join(here, "cf-functions/url-rewrite.js"),
      }),
    });

    const ogNormalizeFn = new cloudfront.Function(this, "OgNormalizeFunction", {
      runtime: cloudfront.FunctionRuntime.JS_2_0,
      code: cloudfront.FunctionCode.fromFile({
        filePath: join(here, "cf-functions/og-normalize.js"),
      }),
    });

    // 6. Optional Route 53 + ACM TLS (us-east-1)
    let hostedZone: route53.IHostedZone | undefined;
    let certificate: acm.ICertificate | undefined;
    let domainNames: string[] | undefined;

    if (hasCustomDomain && props.domainName && props.hostedZoneId) {
      hostedZone = route53.HostedZone.fromHostedZoneAttributes(this, "HostedZone", {
        hostedZoneId: props.hostedZoneId,
        zoneName: props.domainName,
      });
      domainNames = [props.domainName, `www.${props.domainName}`];
      certificate = new acm.Certificate(this, "SiteCertificate", {
        domainName: props.domainName,
        subjectAlternativeNames: [`www.${props.domainName}`],
        validation: acm.CertificateValidation.fromDns(hostedZone),
      });
    }

    // 7. Custom Response Headers Policies (defense-in-depth CSP, HSTS, Permissions-Policy)
    const cspHashes = loadCspScriptHashes(webDistDir);
    const scriptSrc = ["'self'", ...cspHashes].join(" ");
    const webCsp = [
      "default-src 'none'",
      `script-src ${scriptSrc}`,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:",
      "font-src 'self' data:",
      "connect-src 'self'",
      "media-src 'none'",
      "worker-src 'none'",
      "object-src 'none'",
      "frame-src 'none'",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'none'",
      "upgrade-insecure-requests",
    ].join("; ");

    const webHeadersPolicy = new cloudfront.ResponseHeadersPolicy(this, "WebResponseHeadersPolicy", {
      comment: "Strict CSP and security headers for boughtbypalo static web pages",
      securityHeadersBehavior: {
        strictTransportSecurity: {
          accessControlMaxAge: cdk.Duration.days(730),
          includeSubdomains: true,
          preload: true,
          override: true,
        },
        contentTypeOptions: { override: true },
        frameOptions: {
          frameOption: cloudfront.HeadersFrameOption.DENY,
          override: true,
        },
        referrerPolicy: {
          referrerPolicy: cloudfront.HeadersReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN,
          override: true,
        },
        xssProtection: {
          protection: false,
          override: true,
        },
        contentSecurityPolicy: {
          contentSecurityPolicy: webCsp,
          override: true,
        },
      },
      customHeadersBehavior: {
        customHeaders: [
          {
            header: "Permissions-Policy",
            value: "fullscreen=(self), camera=(), microphone=(), geolocation=(), payment=(), usb=()",
            override: true,
          },
          {
            header: "Cross-Origin-Opener-Policy",
            value: "same-origin",
            override: true,
          },
        ],
      },
    });

    const apiHeadersPolicy = new cloudfront.ResponseHeadersPolicy(this, "ApiResponseHeadersPolicy", {
      comment: "Defense-in-depth headers for /api/* Lambda endpoints (including sandboxed SVG)",
      securityHeadersBehavior: {
        strictTransportSecurity: {
          accessControlMaxAge: cdk.Duration.days(730),
          includeSubdomains: true,
          override: true,
        },
        contentTypeOptions: { override: true },
        frameOptions: {
          frameOption: cloudfront.HeadersFrameOption.DENY,
          override: true,
        },
        referrerPolicy: {
          referrerPolicy: cloudfront.HeadersReferrerPolicy.NO_REFERRER,
          override: true,
        },
        contentSecurityPolicy: {
          contentSecurityPolicy: "default-src 'none'; frame-ancestors 'none'; sandbox",
          override: false,
        },
      },
      customHeadersBehavior: {
        customHeaders: [
          {
            header: "Cross-Origin-Resource-Policy",
            value: "cross-origin",
            override: false,
          },
          {
            header: "X-Robots-Tag",
            value: "noindex, nofollow",
            override: true,
          },
        ],
      },
    });

    // 8. Edge cache policies for Lambda routes
    const ogCachePolicy = new cloudfront.CachePolicy(this, "OgCachePolicy", {
      defaultTtl: cdk.Duration.days(7),
      minTtl: cdk.Duration.minutes(1),
      maxTtl: cdk.Duration.days(30),
      queryStringBehavior: cloudfront.CacheQueryStringBehavior.allowList(
        "startup",
        "price",
        "brand",
        "prob",
      ),
      enableAcceptEncodingGzip: false,
      enableAcceptEncodingBrotli: false,
    });

    const liveApiCachePolicy = new cloudfront.CachePolicy(this, "LiveApiCachePolicy", {
      defaultTtl: cdk.Duration.minutes(5),
      minTtl: cdk.Duration.seconds(30),
      maxTtl: cdk.Duration.hours(1),
      queryStringBehavior: cloudfront.CacheQueryStringBehavior.none(),
      enableAcceptEncodingGzip: true,
      enableAcceptEncodingBrotli: true,
    });

    // 9. Optional AWS WAFv2 WebACL (opt-in via -c enableWaf=true)
    let webAclId: string | undefined;
    if (props.enableWaf) {
      const webAcl = new wafv2.CfnWebACL(this, "EdgeWebAcl", {
        defaultAction: { allow: {} },
        scope: "CLOUDFRONT",
        visibilityConfig: {
          cloudWatchMetricsEnabled: true,
          metricName: "BoughtByPaloEdgeWebAcl",
          sampledRequestsEnabled: true,
        },
        rules: [
          {
            name: "RateLimitOgPerIp",
            priority: 1,
            action: { block: {} },
            statement: {
              rateBasedStatement: {
                limit: 100,
                aggregateKeyType: "IP",
                evaluationWindowSec: 300,
                scopeDownStatement: {
                  byteMatchStatement: {
                    searchString: "/api/og",
                    fieldToMatch: { uriPath: {} },
                    positionalConstraint: "EXACTLY",
                    textTransformations: [{ priority: 0, type: "NONE" }],
                  },
                },
              },
            },
            visibilityConfig: {
              cloudWatchMetricsEnabled: true,
              metricName: "RateLimitOgPerIp",
              sampledRequestsEnabled: true,
            },
          },
          {
            name: "RateLimitGlobalPerIp",
            priority: 2,
            action: { block: {} },
            statement: {
              rateBasedStatement: {
                limit: 2000,
                aggregateKeyType: "IP",
                evaluationWindowSec: 300,
              },
            },
            visibilityConfig: {
              cloudWatchMetricsEnabled: true,
              metricName: "RateLimitGlobalPerIp",
              sampledRequestsEnabled: true,
            },
          },
        ],
      });
      webAclId = webAcl.attrArn;
    }

    const s3Origin = origins.S3BucketOrigin.withOriginAccessControl(this.siteBucket);
    const lambdaOrigin = origins.FunctionUrlOrigin.withOriginAccessControl(functionUrl);

    // 10. CloudFront Distribution
    this.distribution = new cloudfront.Distribution(this, "SiteDistribution", {
      comment: "boughtbypalo.com — The Platformization Incident Board",
      httpVersion: cloudfront.HttpVersion.HTTP2_AND_3,
      defaultRootObject: "index.html",
      domainNames,
      certificate,
      ...(certificate
        ? {
            minimumProtocolVersion: cloudfront.SecurityPolicyProtocol.TLS_V1_2_2021,
            sslSupportMethod: cloudfront.SSLMethod.SNI,
          }
        : {}),
      ...(webAclId ? { webAclId } : {}),
      enableLogging: true,
      logBucket: this.accessLogsBucket,
      logFilePrefix: "cloudfront-logs/",
      defaultBehavior: {
        origin: s3Origin,
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        responseHeadersPolicy: webHeadersPolicy,
        functionAssociations: [
          {
            function: urlRewriteFn,
            eventType: cloudfront.FunctionEventType.VIEWER_REQUEST,
          },
        ],
      },
      additionalBehaviors: {
        "/_astro/*": {
          origin: s3Origin,
          viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
          cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
          responseHeadersPolicy: webHeadersPolicy,
        },
        "/api/og": {
          origin: lambdaOrigin,
          viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
          cachePolicy: ogCachePolicy,
          responseHeadersPolicy: apiHeadersPolicy,
          allowedMethods: cloudfront.AllowedMethods.ALLOW_GET_HEAD,
          functionAssociations: [
            {
              function: ogNormalizeFn,
              eventType: cloudfront.FunctionEventType.VIEWER_REQUEST,
            },
          ],
        },
        "/api/badge.svg": {
          origin: lambdaOrigin,
          viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
          cachePolicy: liveApiCachePolicy,
          responseHeadersPolicy: apiHeadersPolicy,
          allowedMethods: cloudfront.AllowedMethods.ALLOW_GET_HEAD,
        },
        "/api/status.json": {
          origin: lambdaOrigin,
          viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
          cachePolicy: liveApiCachePolicy,
          responseHeadersPolicy: apiHeadersPolicy,
          allowedMethods: cloudfront.AllowedMethods.ALLOW_GET_HEAD,
        },
      },
      errorResponses: [
        {
          httpStatus: 404,
          responseHttpStatus: 404,
          responsePagePath: "/404.html",
          ttl: cdk.Duration.minutes(5),
        },
        {
          httpStatus: 403,
          responseHttpStatus: 404,
          responsePagePath: "/404.html",
          ttl: cdk.Duration.seconds(10),
        },
      ],
    });

    // Dual-Auth guardrail for CloudFront -> Lambda Function URL OAC (aws/aws-cdk#35872)
    this.apiFunction.addPermission("AllowCloudFrontInvokeFunction", {
      principal: new iam.ServicePrincipal("cloudfront.amazonaws.com"),
      action: "lambda:InvokeFunction",
      sourceAccount: this.account,
      sourceArn: cdk.Arn.format(
        {
          service: "cloudfront",
          region: "",
          resource: "distribution",
          resourceName: this.distribution.distributionId,
        },
        this,
      ),
    });

    // 11. CloudWatch Alarms for API availability & Denial-of-Wallet detection
    new cloudwatch.Alarm(this, "ApiErrorsAlarm", {
      metric: this.apiFunction.metricErrors({ period: cdk.Duration.minutes(5) }),
      threshold: 5,
      evaluationPeriods: 1,
      alarmDescription: "API Lambda recorded >= 5 errors in 5 minutes",
    });

    new cloudwatch.Alarm(this, "ApiThrottlesAlarm", {
      metric: this.apiFunction.metricThrottles({ period: cdk.Duration.minutes(5) }),
      threshold: 1,
      evaluationPeriods: 1,
      alarmDescription: "API Lambda recorded >= 1 throttle in 5 minutes",
    });

    new cloudwatch.Alarm(this, "ApiInvocationsSpikeAlarm", {
      metric: this.apiFunction.metricInvocations({ period: cdk.Duration.minutes(5) }),
      threshold: 5000,
      evaluationPeriods: 1,
      alarmDescription: "API Lambda invocation spike (>= 5000 in 5 minutes)",
    });

    // 12. Route 53 alias records (only when domainName + hostedZoneId provided)
    if (hasCustomDomain && hostedZone && props.domainName) {
      const target = route53.RecordTarget.fromAlias(
        new targets.CloudFrontTarget(this.distribution),
      );
      new route53.ARecord(this, "ApexARecord", { zone: hostedZone, target });
      new route53.AaaaRecord(this, "ApexAaaaRecord", { zone: hostedZone, target });
      new route53.ARecord(this, "WwwARecord", {
        zone: hostedZone,
        recordName: "www",
        target,
      });
      new route53.AaaaRecord(this, "WwwAaaaRecord", {
        zone: hostedZone,
        recordName: "www",
        target,
      });
    }

    // 13. Ordered two-pass S3 static asset deployment (hashed assets first, then HTML/OG/static)
    if (!props.skipWebAssetDeploy) {
      const deployLogGroup = new logs.LogGroup(this, "AssetDeployLogGroup", {
        retention: logs.RetentionDays.TWO_WEEKS,
        removalPolicy: cdk.RemovalPolicy.DESTROY,
      });

      const deployHashed = new s3deploy.BucketDeployment(this, "DeployHashedAssets", {
        destinationBucket: this.siteBucket,
        // Point directly at dist/_astro: CDK's glob exclude ["**", "!_astro/**"] prunes the
        // _astro directory itself before the negation can re-include its files (empty upload).
        sources: [s3deploy.Source.asset(join(webDistDir, "_astro"))],
        destinationKeyPrefix: "_astro/",
        cacheControl: [
          s3deploy.CacheControl.fromString("public, max-age=31536000, immutable"),
        ],
        logGroup: deployLogGroup,
        prune: false,
      });

      const deployHtml = new s3deploy.BucketDeployment(this, "DeployHtmlAndStatic", {
        destinationBucket: this.siteBucket,
        sources: [s3deploy.Source.asset(webDistDir, { exclude: ["_astro/**", "csp-hashes.json"] })],
        cacheControl: [
          s3deploy.CacheControl.fromString("public, max-age=300, must-revalidate"),
        ],
        logGroup: deployLogGroup,
        distribution: this.distribution,
        distributionPaths: [
          "/",
          "/index.html",
          "/404.html",
          "/play",
          "/play/*",
          "/acquisitions/*",
          "/og/*",
          "/favicon.svg",
          "/robots.txt",
          "/theme-init.js",
        ],
        prune: false,
      });

      deployHtml.node.addDependency(deployHashed);
    }

    // 14. Stack Outputs
    const primaryUrl = hasCustomDomain
      ? `https://${props.domainName}`
      : `https://${this.distribution.distributionDomainName}`;

    new cdk.CfnOutput(this, "DistributionUrl", { value: primaryUrl });
    new cdk.CfnOutput(this, "DistributionId", { value: this.distribution.distributionId });
    new cdk.CfnOutput(this, "SiteBucketName", { value: this.siteBucket.bucketName });
    new cdk.CfnOutput(this, "AccessLogsBucketName", { value: this.accessLogsBucket.bucketName });
    new cdk.CfnOutput(this, "ApiFunctionName", { value: this.apiFunction.functionName });
  }
}
