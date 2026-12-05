import { generateKeyPairSync, randomUUID } from "node:crypto";

const { privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const jwk = privateKey.export({ format: "jwk" });
process.stdout.write(JSON.stringify([{
  ...jwk, kid: randomUUID(), use: "sig", key_ops: ["sign", "verify"],
  alg: "ES256", ext: true,
}]) + "\n");
