import * as cdk from "aws-cdk-lib";
import * as iam from "aws-cdk-lib/aws-iam";
import * as route53 from "aws-cdk-lib/aws-route53";
import { Construct } from "constructs";

export interface BoughtByPaloFoundationStackProps extends cdk.StackProps {
  domainName?: string;
  githubRepo?: string;
  githubEnvironment?: string;
  githubOidcSub?: string;
  deployRoleName?: string;
  oidcThumbprints?: string[];
}

export class BoughtByPaloFoundationStack extends cdk.Stack {
  public readonly hostedZone: route53.PublicHostedZone;
  public readonly oidcProvider: iam.CfnOIDCProvider;
  public readonly deployRole: iam.Role;

  constructor(scope: Construct, id: string, props: BoughtByPaloFoundationStackProps = {}) {
    super(scope, id, props);

    const domainName = props.domainName ?? "boughtbypalo.com";
    const githubRepo = props.githubRepo ?? "CoreOxide/boughtbypalo";
    const githubEnvironment = props.githubEnvironment ?? "production";
    const githubOidcSub =
      props.githubOidcSub ??
      `repo:CoreOxide@58911092/boughtbypalo@1510415922:environment:${githubEnvironment}`;
    const deployRoleName = props.deployRoleName ?? "github-actions-boughtbypalo-deploy";
    const oidcThumbprints = props.oidcThumbprints ?? ["ab9d0263244dd0326eb67015705a667e79cfe998"];

    // Keep strictly to 3 CFN resources with no separate AWS::IAM::Policy or custom resources
    // so existing account-level prerequisites can be imported cleanly via `cdk import`.
    this.hostedZone = new route53.PublicHostedZone(this, "HostedZone", {
      zoneName: domainName,
    });
    this.hostedZone.applyRemovalPolicy(cdk.RemovalPolicy.RETAIN);

    this.oidcProvider = new iam.CfnOIDCProvider(this, "GitHubOidcProvider", {
      url: "https://token.actions.githubusercontent.com",
      clientIdList: ["sts.amazonaws.com"],
      thumbprintList: oidcThumbprints,
    });
    this.oidcProvider.applyRemovalPolicy(cdk.RemovalPolicy.RETAIN);

    this.deployRole = new iam.Role(this, "GitHubDeployRole", {
      roleName: deployRoleName,
      description: `GitHub Actions OIDC deploy role for ${githubRepo} ${githubEnvironment} environment`,
      assumedBy: new iam.FederatedPrincipal(
        this.oidcProvider.attrArn,
        {
          StringEquals: {
            "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
            "token.actions.githubusercontent.com:sub": githubOidcSub,
          },
        },
        "sts:AssumeRoleWithWebIdentity",
      ),
      inlinePolicies: {
        "cdk-bootstrap-assume": new iam.PolicyDocument({
          statements: [
            new iam.PolicyStatement({
              effect: iam.Effect.ALLOW,
              actions: ["sts:AssumeRole"],
              resources: [`arn:aws:iam::${this.account}:role/cdk-hnb659fds-*-${this.account}-us-east-1`],
            }),
          ],
        }),
      },
    });
    this.deployRole.applyRemovalPolicy(cdk.RemovalPolicy.RETAIN);

    new cdk.CfnOutput(this, "HostedZoneId", {
      value: this.hostedZone.hostedZoneId,
    });
    new cdk.CfnOutput(this, "GitHubOidcProviderArn", {
      value: this.oidcProvider.attrArn,
    });
    new cdk.CfnOutput(this, "DeployRoleArn", {
      value: this.deployRole.roleArn,
    });
  }
}
