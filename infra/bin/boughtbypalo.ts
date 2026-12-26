import * as cdk from "aws-cdk-lib";
import { BoughtByPaloFoundationStack } from "../lib/boughtbypalo-foundation-stack.js";
import { BoughtByPaloStack } from "../lib/boughtbypalo-stack.js";

const app = new cdk.App();

const domainName = app.node.tryGetContext("domainName") as string | undefined;
const hostedZoneId = app.node.tryGetContext("hostedZoneId") as string | undefined;
const enableWafRaw = app.node.tryGetContext("enableWaf");
const enableWaf = enableWafRaw === true || enableWafRaw === "true";

const terminationRaw = app.node.tryGetContext("terminationProtection");
const terminationProtection = terminationRaw === true || terminationRaw === "true";

const concurrencyRaw = app.node.tryGetContext("apiReservedConcurrency");
let apiReservedConcurrency: number | undefined;
if (concurrencyRaw !== undefined && concurrencyRaw !== "") {
  const parsed = Number(concurrencyRaw);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new Error(`Invalid apiReservedConcurrency context value: ${String(concurrencyRaw)}`);
  }
  apiReservedConcurrency = parsed;
}

new BoughtByPaloFoundationStack(app, "BoughtByPaloFoundationStack", {
  env: {
    account: process.env.CDK_DEFAULT_ACCOUNT,
    region: process.env.CDK_DEFAULT_REGION ?? "us-east-1",
  },
  domainName: domainName ?? "boughtbypalo.com",
  terminationProtection: true,
});

new BoughtByPaloStack(app, "BoughtByPaloStack", {
  env: {
    account: process.env.CDK_DEFAULT_ACCOUNT,
    region: process.env.CDK_DEFAULT_REGION ?? "us-east-1",
  },
  domainName,
  hostedZoneId,
  enableWaf,
  apiReservedConcurrency,
  terminationProtection,
});
