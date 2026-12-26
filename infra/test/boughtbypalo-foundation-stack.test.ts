import * as cdk from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import { describe, expect, it } from "vitest";
import { BoughtByPaloFoundationStack } from "../lib/boughtbypalo-foundation-stack.js";

describe("BoughtByPaloFoundationStack", () => {
  it("synthesizes exactly 3 retained resources with least-privilege GitHub OIDC trust and inline policy", () => {
    const app = new cdk.App();
    const stack = new BoughtByPaloFoundationStack(app, "TestFoundationStack", {
      env: { account: "111122223333", region: "us-east-1" },
      terminationProtection: true,
    });
    const template = Template.fromStack(stack);

    template.resourceCountIs("AWS::Route53::HostedZone", 1);
    template.resourceCountIs("AWS::IAM::OIDCProvider", 1);
    template.resourceCountIs("AWS::IAM::Role", 1);
    template.resourceCountIs("AWS::IAM::Policy", 0);

    const resources = template.toJSON().Resources as Record<
      string,
      { Type: string; DeletionPolicy?: string }
    >;
    const customResources = Object.values(resources).filter((r) => r.Type.startsWith("Custom::"));
    expect(customResources).toHaveLength(0);

    for (const resource of Object.values(resources)) {
      expect(resource.DeletionPolicy).toBe("Retain");
    }

    template.hasResourceProperties("AWS::Route53::HostedZone", {
      Name: "boughtbypalo.com.",
    });

    template.hasResourceProperties("AWS::IAM::OIDCProvider", {
      Url: "https://token.actions.githubusercontent.com",
      ClientIdList: ["sts.amazonaws.com"],
      ThumbprintList: ["ab9d0263244dd0326eb67015705a667e79cfe998"],
    });

    template.hasResourceProperties("AWS::IAM::Role", {
      RoleName: "github-actions-boughtbypalo-deploy",
      Description: "GitHub Actions OIDC deploy role for CoreOxide/boughtbypalo production environment",
      AssumeRolePolicyDocument: {
        Statement: [
          {
            Action: "sts:AssumeRoleWithWebIdentity",
            Effect: "Allow",
            Principal: {
              Federated: {
                "Fn::GetAtt": [Match.anyValue(), "Arn"],
              },
            },
            Condition: {
              StringEquals: {
                "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
                "token.actions.githubusercontent.com:sub":
                  "repo:CoreOxide@58911092/boughtbypalo@1510415922:environment:production",
              },
            },
          },
        ],
        Version: "2012-10-17",
      },
      Policies: [
        {
          PolicyName: "cdk-bootstrap-assume",
          PolicyDocument: {
            Statement: [
              {
                Action: "sts:AssumeRole",
                Effect: "Allow",
                Resource: "arn:aws:iam::111122223333:role/cdk-hnb659fds-*-111122223333-us-east-1",
              },
            ],
            Version: "2012-10-17",
          },
        },
      ],
    });
  }, 30_000);
});
