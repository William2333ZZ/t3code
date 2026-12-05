import type { EmployeeHostConfigureInput } from "@t3tools/contracts";

export interface EmployeeHostForm {
  readonly gatewayUrl: string;
  readonly name: string;
  readonly token: string;
  readonly authority: string;
}

export const EMPTY_EMPLOYEE_HOST_FORM: EmployeeHostForm = {
  gatewayUrl: "",
  name: "",
  token: "",
  authority: "",
};

/** What the form asks the server for, or null while it is not yet something a gateway would accept. */
export function readEmployeeHostForm(form: EmployeeHostForm): EmployeeHostConfigureInput | null {
  const gatewayUrl = form.gatewayUrl.trim();
  const name = form.name.trim();
  const token = form.token.trim();
  const authority = form.authority.trim();
  if (!URL.canParse(gatewayUrl) || !/^https?:$/.test(new URL(gatewayUrl).protocol)) return null;
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(name) || token === "") return null;
  return { gatewayUrl, name, token, ...(authority === "" ? {} : { authority }) };
}

/** The form a team's code fills in (`supersteward://host?url=…&name=…&token=…&ca=…`), or null when it is not one. */
export function readEmployeeHostCode(code: string): EmployeeHostForm | null {
  const text = code.trim();
  if (!text.startsWith("supersteward://host?")) return null;
  const given = new URLSearchParams(text.slice(text.indexOf("?") + 1));
  const form = {
    gatewayUrl: given.get("url") ?? "",
    name: given.get("name") ?? "",
    token: given.get("token") ?? "",
    authority: given.get("ca") ?? "",
  };
  return readEmployeeHostForm(form) === null ? null : form;
}
