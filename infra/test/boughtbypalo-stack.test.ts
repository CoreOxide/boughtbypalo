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

    // 1. S3 bucket blocks all public access and enforces SSL
    template.hasResourceProperties("AWS::S3::Bucket", {
      PublicAccessBlockConfiguration: {
        BlockPublicAcls: true,
        BlockPublicPolicy: true,
        IgnorePublicAcls: true,
        RestrictPublicBuckets: true,
      },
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

    // 3. Lambda Function URL uses AWS_IAM and grants Dual-Auth permissions to CloudFront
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
    });

    // 4. CloudFront Function is associated on viewer-request
    template.hasResourceProperties("AWS::CloudFront::Distribution", {
      DistributionConfig: {
        DefaultCacheBehavior: {
          FunctionAssociations: Match.arrayWith([
            Match.objectLike({ EventType: "viewer-request" }),
          ]),
        },
        CustomErrorResponses: Match.arrayWith([
          Match.objectLike({ ErrorCode: 404, ResponseCode: 404, ResponsePagePath: "/404.html" }),
          Match.objectLike({ ErrorCode: 403, ResponseCode: 404, ResponsePagePath: "/404.html" }),
        ]),
      },
    });

    // No ACM certificate or Route 53 records when domainName/hostedZoneId are omitted
    template.resourceCountIs("AWS::CertificateManager::Certificate", 0);
    template.resourceCountIs("AWS::Route53::RecordSet", 0);
    expect(stack.apiFunction.architecture.name).toBe("arm64");
  });

  it("provisions ACM certificate and apex + www Route 53 A/AAAA records when custom domain context is passed", () => {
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
      },
    });
  });
});
