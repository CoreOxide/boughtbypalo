import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as cdk from "aws-cdk-lib";
import * as acm from "aws-cdk-lib/aws-certificatemanager";
import * as cloudfront from "aws-cdk-lib/aws-cloudfront";
import * as origins from "aws-cdk-lib/aws-cloudfront-origins";
import * as iam from "aws-cdk-lib/aws-iam";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as nodejs from "aws-cdk-lib/aws-lambda-nodejs";
import * as logs from "aws-cdk-lib/aws-logs";
import * as route53 from "aws-cdk-lib/aws-route53";
import * as targets from "aws-cdk-lib/aws-route53-targets";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as s3deploy from "aws-cdk-lib/aws-s3-deployment";
import { Construct } from "constructs";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "../..");

export interface BoughtByPaloStackProps extends cdk.StackProps {
  domainName?: string;
  hostedZoneId?: string;
  skipWebAssetDeploy?: boolean;
}

export class BoughtByPaloStack extends cdk.Stack {
  public readonly distribution: cloudfront.Distribution;
  public readonly siteBucket: s3.Bucket;
  public readonly apiFunction: nodejs.NodejsFunction;

  constructor(scope: Construct, id: string, props: BoughtByPaloStackProps = {}) {
    super(scope, id, props);

    const hasCustomDomain = Boolean(props.domainName && props.hostedZoneId);
    const apiEntry = join(repoRoot, "apps/api/src/handler.ts");
    const webDistDir = join(repoRoot, "apps/web/dist");
    const lockFilePath = join(repoRoot, "pnpm-lock.yaml");
    const copyAssetsScript = join(repoRoot, "infra/scripts/copy-api-assets.mjs");

    // 1. Private S3 bucket (all public access blocked; CloudFront OAC reads objects)
    this.siteBucket = new s3.Bucket(this, "SiteBucket", {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      removalPolicy: cdk.RemovalPolicy.RETAIN,
      autoDeleteObjects: false,
    });

    // 2. Dynamic OG + Live Badge + Status JSON Lambda (arm64, Node.js 22)
    this.apiFunction = new nodejs.NodejsFunction(this, "ApiFunction", {
      runtime: lambda.Runtime.NODEJS_22_X,
      architecture: lambda.Architecture.ARM_64,
      memorySize: 512,
      timeout: cdk.Duration.seconds(10),
      logRetention: logs.RetentionDays.TWO_WEEKS,
      entry: apiEntry,
      handler: "handler",
      ...(existsSync(lockFilePath) ? { depsLockFilePath: lockFilePath } : {}),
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
            `node "${copyAssetsScript}" "${outputDir}"`,
          ],
        },
      },
    });

    // IAM-authenticated Function URL locked down behind CloudFront OAC
    const functionUrl = this.apiFunction.addFunctionUrl({
      authType: lambda.FunctionUrlAuthType.AWS_IAM,
    });

    // 3. CloudFront Function for www redirect & clean-URL index.html rewriting
    const urlRewriteFn = new cloudfront.Function(this, "UrlRewriteFunction", {
      runtime: cloudfront.FunctionRuntime.JS_2_0,
      code: cloudfront.FunctionCode.fromFile({
        filePath: join(here, "cf-functions/url-rewrite.js"),
      }),
    });

    // 4. Optional Route 53 + ACM TLS (us-east-1)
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

    // 5. Edge cache policies for Lambda routes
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
      enableAcceptEncodingGzip: true,
      enableAcceptEncodingBrotli: true,
    });

    const liveApiCachePolicy = new cloudfront.CachePolicy(this, "LiveApiCachePolicy", {
      defaultTtl: cdk.Duration.minutes(5),
      minTtl: cdk.Duration.seconds(30),
      maxTtl: cdk.Duration.hours(1),
      queryStringBehavior: cloudfront.CacheQueryStringBehavior.none(),
      enableAcceptEncodingGzip: true,
      enableAcceptEncodingBrotli: true,
    });

    const s3Origin = origins.S3BucketOrigin.withOriginAccessControl(this.siteBucket);
    const lambdaOrigin = origins.FunctionUrlOrigin.withOriginAccessControl(functionUrl);

    // 6. CloudFront Distribution
    this.distribution = new cloudfront.Distribution(this, "SiteDistribution", {
      comment: "boughtbypalo.com — The Platformization Incident Board",
      httpVersion: cloudfront.HttpVersion.HTTP2_AND_3,
      defaultRootObject: "index.html",
      domainNames,
      certificate,
      defaultBehavior: {
        origin: s3Origin,
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        responseHeadersPolicy: cloudfront.ResponseHeadersPolicy.SECURITY_HEADERS,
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
          responseHeadersPolicy: cloudfront.ResponseHeadersPolicy.SECURITY_HEADERS,
        },
        "/api/og": {
          origin: lambdaOrigin,
          viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
          cachePolicy: ogCachePolicy,
          allowedMethods: cloudfront.AllowedMethods.ALLOW_GET_HEAD,
        },
        "/api/badge.svg": {
          origin: lambdaOrigin,
          viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
          cachePolicy: liveApiCachePolicy,
          allowedMethods: cloudfront.AllowedMethods.ALLOW_GET_HEAD,
        },
        "/api/status.json": {
          origin: lambdaOrigin,
          viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
          cachePolicy: liveApiCachePolicy,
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
          ttl: cdk.Duration.minutes(5),
        },
      ],
    });

    // Dual-Auth guardrail for CloudFront -> Lambda Function URL OAC (aws/aws-cdk#35872)
    this.apiFunction.addPermission("AllowCloudFrontInvokeFunction", {
      principal: new iam.ServicePrincipal("cloudfront.amazonaws.com"),
      action: "lambda:InvokeFunction",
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

    // 7. Route 53 alias records (only when domainName + hostedZoneId provided)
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

    // 8. Two-pass S3 static asset deployment (immutable hashed assets + short-TTL HTML/OG)
    if (!props.skipWebAssetDeploy) {
      new s3deploy.BucketDeployment(this, "DeployHashedAssets", {
        destinationBucket: this.siteBucket,
        sources: [s3deploy.Source.asset(webDistDir, { exclude: ["**", "!_astro/**"] })],
        cacheControl: [
          s3deploy.CacheControl.fromString("public, max-age=31536000, immutable"),
        ],
        prune: false,
      });

      new s3deploy.BucketDeployment(this, "DeployHtmlAndStatic", {
        destinationBucket: this.siteBucket,
        sources: [s3deploy.Source.asset(webDistDir, { exclude: ["_astro/**"] })],
        cacheControl: [
          s3deploy.CacheControl.fromString("public, max-age=300, must-revalidate"),
        ],
        distribution: this.distribution,
        distributionPaths: ["/", "/index.html", "/404.html", "/acquisitions/*", "/og/*"],
        prune: false,
      });
    }

    // 9. Stack Outputs
    const primaryUrl = hasCustomDomain
      ? `https://${props.domainName}`
      : `https://${this.distribution.distributionDomainName}`;

    new cdk.CfnOutput(this, "DistributionUrl", { value: primaryUrl });
    new cdk.CfnOutput(this, "DistributionId", { value: this.distribution.distributionId });
    new cdk.CfnOutput(this, "SiteBucketName", { value: this.siteBucket.bucketName });
    new cdk.CfnOutput(this, "ApiFunctionName", { value: this.apiFunction.functionName });
  }
}
