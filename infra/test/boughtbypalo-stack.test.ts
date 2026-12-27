import * as cdk from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import { describe, expect, it } from "vitest";
import { BoughtByPaloStack } from "../lib/boughtbypalo-stack.js";

describe("BoughtByPaloStack", () => {
  it("synthesizes private S3 + CloudFront OAC + Dual-Auth Lambda Function URL in default mode", () => {
    const app = new cdk.App();
    const stack = new BoughtByPaloStack(app, "TestDefaultStack", {
      env: { account: "111122223333", region: "us-east-1" },
      skipWebAssetDeploy: true,
    });
    const template = Template.fromStack(stack);

    // 1. Both SiteBucket and AccessLogsBucket block all public access and enforce SSL; SiteBucket is versioned + logged
    template.resourceCountIs("AWS::S3::Bucket", 2);
    template.hasResourceProperties("AWS::S3::Bucket", {
      PublicAccessBlockConfiguration: {
        BlockPublicAcls: true,
        BlockPublicPolicy: true,
        IgnorePublicAcls: true,
        RestrictPublicBuckets: true,
      },
      VersioningConfiguration: { Status: "Enabled" },
      OwnershipControls: { Rules: [{ ObjectOwnership: "BucketOwnerEnforced" }] },
      LoggingConfiguration: Match.objectLike({ LogFilePrefix: "s3-access-logs/" }),
    });
    template.hasResourceProperties("AWS::S3::BucketPolicy", {
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({
            Effect: "Deny",
            Condition: { Bool: { "aws:SecureTransport": "false" } },
          }),
        ]),
      },
    });

    // 2. OAC attached for BOTH S3 and Lambda Function URL origins
    template.resourceCountIs("AWS::CloudFront::OriginAccessControl", 2);

    // 3. Explicit LogGroup + least-privilege role (no deprecated Custom::LogRetention Lambda)
    template.resourceCountIs("Custom::LogRetention", 0);
    template.resourceCountIs("AWS::Logs::LogGroup", 1);

    // 4. Lambda Function URL uses AWS_IAM and grants Dual-Auth permissions scoped by SourceAccount & SourceArn
    template.hasResourceProperties("AWS::Lambda::Url", {
      AuthType: "AWS_IAM",
    });
    template.hasResourceProperties("AWS::Lambda::Permission", {
      Action: "lambda:InvokeFunctionUrl",
      Principal: "cloudfront.amazonaws.com",
    });
    template.hasResourceProperties("AWS::Lambda::Permission", {
      Action: "lambda:InvokeFunction",
      Principal: "cloudfront.amazonaws.com",
      SourceAccount: "111122223333",
    });

    // 5. Custom ResponseHeadersPolicies for web and /api/* (CSP, HSTS, Permissions-Policy, sandboxed SVG)
    template.resourceCountIs("AWS::CloudFront::ResponseHeadersPolicy", 2);
    template.hasResourceProperties("AWS::CloudFront::ResponseHeadersPolicy", {
      ResponseHeadersPolicyConfig: {
        SecurityHeadersConfig: {
          StrictTransportSecurity: Match.objectLike({
            AccessControlMaxAgeSec: 63072000,
            IncludeSubdomains: true,
            Preload: true,
            Override: true,
          }),
          ContentSecurityPolicy: Match.objectLike({
            Override: true,
          }),
          XSSProtection: {
            Protection: false,
            Override: true,
          },
        },
        CustomHeadersConfig: {
          Items: Match.arrayWith([
            Match.objectLike({ Header: "Permissions-Policy", Value: Match.stringLikeRegexp("fullscreen=\\(self\\)") }),
          ]),
        },
      },
    });
    template.hasResourceProperties("AWS::CloudFront::ResponseHeadersPolicy", {
      ResponseHeadersPolicyConfig: {
        SecurityHeadersConfig: {
          ContentSecurityPolicy: {
            ContentSecurityPolicy: "default-src 'none'; frame-ancestors 'none'; sandbox",
            Override: false,
          },
        },
      },
    });

    // 6. OgCachePolicy disables gzip/brotli for PNGs
    template.hasResourceProperties("AWS::CloudFront::CachePolicy", {
      CachePolicyConfig: {
        ParametersInCacheKeyAndForwardedToOrigin: {
          EnableAcceptEncodingGzip: false,
          EnableAcceptEncodingBrotli: false,
          QueryStringsConfig: {
            QueryStringBehavior: "whitelist",
            QueryStrings: ["startup", "price", "brand", "prob"],
          },
        },
      },
    });

    // 7. CloudFront Functions attached (url-rewrite + og-normalize), logging enabled, 403 TTL reduced to 10s
    template.resourceCountIs("AWS::CloudFront::Function", 2);
    template.hasResourceProperties("AWS::CloudFront::Distribution", {
      DistributionConfig: {
        Logging: Match.objectLike({ Prefix: "cloudfront-logs/" }),
        DefaultCacheBehavior: {
          ResponseHeadersPolicyId: Match.anyValue(),
          FunctionAssociations: Match.arrayWith([
            Match.objectLike({ EventType: "viewer-request" }),
          ]),
        },
        CacheBehaviors: Match.arrayWith([
          Match.objectLike({
            PathPattern: "/api/og",
            ResponseHeadersPolicyId: Match.anyValue(),
            FunctionAssociations: Match.arrayWith([
              Match.objectLike({ EventType: "viewer-request" }),
            ]),
          }),
          Match.objectLike({
            PathPattern: "/api/badge.svg",
            ResponseHeadersPolicyId: Match.anyValue(),
          }),
          Match.objectLike({
            PathPattern: "/api/status.json",
            ResponseHeadersPolicyId: Match.anyValue(),
          }),
        ]),
        CustomErrorResponses: Match.arrayWith([
          Match.objectLike({ ErrorCode: 404, ResponseCode: 404, ResponsePagePath: "/404.html" }),
          Match.objectLike({ ErrorCode: 403, ResponseCode: 404, ResponsePagePath: "/404.html", ErrorCachingMinTTL: 10 }),
        ]),
      },
    });

    // 8. CloudWatch alarms provisioned; WAF & reserved concurrency omitted by default
    template.resourceCountIs("AWS::CloudWatch::Alarm", 3);
    template.resourceCountIs("AWS::WAFv2::WebACL", 0);

    // No ACM certificate or Route 53 records when domainName/hostedZoneId are omitted
    template.resourceCountIs("AWS::CertificateManager::Certificate", 0);
    template.resourceCountIs("AWS::Route53::RecordSet", 0);
    expect(stack.apiFunction.architecture.name).toBe("arm64");
    template.hasResourceProperties("AWS::Lambda::Function", {
      Runtime: "nodejs24.x",
    });
  });

  it("provisions ACM certificate, explicit TLSv1.2_2021, and apex + www Route 53 A/AAAA records when custom domain context is passed", () => {
    const app = new cdk.App();
    const stack = new BoughtByPaloStack(app, "TestDomainStack", {
      env: { account: "111122223333", region: "us-east-1" },
      domainName: "boughtbypalo.com",
      hostedZoneId: "Z1234567890ABC",
      skipWebAssetDeploy: true,
    });
    const template = Template.fromStack(stack);

    template.hasResourceProperties("AWS::CertificateManager::Certificate", {
      DomainName: "boughtbypalo.com",
      SubjectAlternativeNames: ["www.boughtbypalo.com"],
      ValidationMethod: "DNS",
    });
    template.resourceCountIs("AWS::Route53::RecordSet", 4);
    template.hasResourceProperties("AWS::CloudFront::Distribution", {
      DistributionConfig: {
        Aliases: ["boughtbypalo.com", "www.boughtbypalo.com"],
        ViewerCertificate: Match.objectLike({
          MinimumProtocolVersion: "TLSv1.2_2021",
          SslSupportMethod: "sni-only",
        }),
      },
    });
  });

  it("supports opt-in WAFv2 rate limiting and Lambda reserved concurrency", () => {
    const app = new cdk.App();
    const stack = new BoughtByPaloStack(app, "TestHardenedStack", {
      env: { account: "111122223333", region: "us-east-1" },
      skipWebAssetDeploy: true,
      enableWaf: true,
      apiReservedConcurrency: 15,
    });
    const template = Template.fromStack(stack);

    template.resourceCountIs("AWS::WAFv2::WebACL", 1);
    template.hasResourceProperties("AWS::CloudFront::Distribution", {
      DistributionConfig: {
        WebACLId: Match.anyValue(),
      },
    });
    template.hasResourceProperties("AWS::Lambda::Function", {
      ReservedConcurrentExecutions: 15,
    });
  });

  it("fails fast on partial or invalid custom domain context", () => {
    const app = new cdk.App();
    expect(
      () =>
        new BoughtByPaloStack(app, "PartialDomainStack", {
          env: { account: "111122223333", region: "us-east-1" },
          domainName: "boughtbypalo.com",
          skipWebAssetDeploy: true,
        }),
    ).toThrow(/Both domainName and hostedZoneId/);
    expect(
      () =>
        new BoughtByPaloStack(app, "BadDomainStack", {
          env: { account: "111122223333", region: "us-east-1" },
          domainName: "www.boughtbypalo.com",
          hostedZoneId: "Z1234567890ABC",
          skipWebAssetDeploy: true,
        }),
    ).toThrow(/Invalid apex domainName/);
  });
});
