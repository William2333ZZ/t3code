import { describe, expect, it } from "vite-plus/test";

import {
  EMPTY_EMPLOYEE_HOST_FORM,
  readEmployeeHostCode,
  readEmployeeHostForm,
} from "./EmployeeHostSetting.logic";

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

describe("readEmployeeHostCode", () => {
  it("fills the form from a team's code and takes nothing else for one", () => {
    const code = `supersteward://host?${new URLSearchParams({
      url: "https://gw.test:41010",
      name: "out-nova",
      token: "a+b/c=",
      ca: "-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----\n",
    })}`;
    expect(readEmployeeHostCode(` ${code}\n`)).toEqual({
      gatewayUrl: "https://gw.test:41010",
      name: "out-nova",
      token: "a+b/c=",
      authority: "-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----\n",
    });
    expect(
      readEmployeeHostCode("supersteward://gateway?url=https://gw.test&name=a&token=b"),
    ).toBeNull();
    expect(
      readEmployeeHostCode("supersteward://host?url=https://gw.test&name=out-nova"),
    ).toBeNull();
    expect(readEmployeeHostCode("https://gw.test")).toBeNull();
  });
});
