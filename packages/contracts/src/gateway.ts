import * as Schema from "effect/Schema";

import { TrimmedNonEmptyString } from "./baseSchemas.ts";

export const GatewayUplinkState = Schema.Literals(["off", "connecting", "connected", "failed"]);
export type GatewayUplinkState = typeof GatewayUplinkState.Type;

/** How this environment is reached through a gateway it connects out to. Never carries the token. */
export const GatewayUplinkStatus = Schema.Struct({
  state: GatewayUplinkState,
  gatewayUrl: Schema.optionalKey(Schema.String),
  name: Schema.optionalKey(Schema.String),
  /** Where clients reach this environment while it is connected. */
  address: Schema.optionalKey(Schema.String),
  /** Why the last attempt ended, while `failed`. */
  reason: Schema.optionalKey(Schema.String),
  /** Set by the host's environment variables, so it cannot be changed from a client. */
  managed: Schema.Boolean,
});
export type GatewayUplinkStatus = typeof GatewayUplinkStatus.Type;

export const GatewayUplinkConfigureInput = Schema.Struct({
  gatewayUrl: TrimmedNonEmptyString,
  name: TrimmedNonEmptyString,
  token: TrimmedNonEmptyString,
  /** The gateway's certificate authority, DER in base64url, when its certificate is private. */
  authority: Schema.optionalKey(TrimmedNonEmptyString),
});
export type GatewayUplinkConfigureInput = typeof GatewayUplinkConfigureInput.Type;

export class GatewayUplinkConfigureError extends Schema.TaggedError<GatewayUplinkConfigureError>()(
  "GatewayUplinkConfigureError",
  { reason: Schema.Literals(["invalid-address", "managed", "storage"]) },
) {
  override get message(): string {
    if (this.reason === "invalid-address") return "The gateway address is not an http(s) URL.";
    if (this.reason === "managed") return "The gateway is set by this machine's environment.";
    return "The gateway settings could not be saved.";
  }
}

/** Whether this computer hosts a team employee, and how that is going. Never carries the token. */
export const EmployeeHostStatus = Schema.Struct({
  state: GatewayUplinkState,
  gatewayUrl: Schema.optionalKey(Schema.String),
  /** The name this computer connects as: the hosted employee's workstation. */
  name: Schema.optionalKey(Schema.String),
  /** Why the last attempt ended, while `failed`. */
  reason: Schema.optionalKey(Schema.String),
  /** Set by the host's environment variables, so it cannot be changed from a client. */
  managed: Schema.Boolean,
  /** Whether the employee's own server is running on this computer. */
  serverRunning: Schema.Boolean,
});
export type EmployeeHostStatus = typeof EmployeeHostStatus.Type;

export const EmployeeHostConfigureInput = GatewayUplinkConfigureInput;
export type EmployeeHostConfigureInput = typeof EmployeeHostConfigureInput.Type;

export class EmployeeHostConfigureError extends Schema.TaggedError<EmployeeHostConfigureError>()(
  "EmployeeHostConfigureError",
  {
    reason: Schema.Literals([
      "invalid-address",
      "invalid-name",
      "managed",
      "storage",
      "unsupported",
    ]),
  },
) {
  override get message(): string {
    if (this.reason === "invalid-address") return "The gateway address is not an http(s) URL.";
    if (this.reason === "invalid-name") {
      return "The name may only hold letters, digits, dots, dashes and underscores.";
    }
    if (this.reason === "managed") return "Hosting is set by this machine's environment.";
    if (this.reason === "unsupported") return "This computer cannot host an employee.";
    return "The hosting settings could not be saved, or the hosted home could not be prepared.";
  }
}
