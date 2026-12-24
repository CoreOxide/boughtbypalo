import * as cdk from "aws-cdk-lib";
import { BoughtByPaloStack } from "../lib/boughtbypalo-stack.js";

const app = new cdk.App();

const domainName = app.node.tryGetContext("domainName") as string | undefined;
const hostedZoneId = app.node.tryGetContext("hostedZoneId") as string | undefined;

new BoughtByPaloStack(app, "BoughtByPaloStack", {
  env: {
    account: process.env.CDK_DEFAULT_ACCOUNT,
    region: process.env.CDK_DEFAULT_REGION ?? "us-east-1",
  },
  domainName,
  hostedZoneId,
});
