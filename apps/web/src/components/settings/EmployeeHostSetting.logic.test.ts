import { describe, expect, it } from "vite-plus/test";

import { EMPTY_EMPLOYEE_HOST_FORM, readEmployeeHostForm } from "./EmployeeHostSetting.logic";

describe("readEmployeeHostForm", () => {
  const filled = {
    gatewayUrl: " https://gw.test:41010 ",
    name: " out-nova ",
    token: " abc ",
    authority: "",
  };

  it("reads a filled form, leaving out an authority that was not given", () => {
    expect(readEmployeeHostForm(filled)).toEqual({
      gatewayUrl: "https://gw.test:41010",
      name: "out-nova",
      token: "abc",
    });
    expect(readEmployeeHostForm({ ...filled, authority: " MIIB " })?.authority).toBe("MIIB");
  });

  it("is not ready while the address, the name or the token would be refused", () => {
    for (const form of [
      EMPTY_EMPLOYEE_HOST_FORM,
      { ...filled, gatewayUrl: "gw.test" },
      { ...filled, gatewayUrl: "ftp://gw.test" },
      { ...filled, name: "../out" },
      { ...filled, name: "out nova" },
      { ...filled, token: "  " },
    ]) {
      expect(readEmployeeHostForm(form), JSON.stringify(form)).toBeNull();
    }
  });
});
