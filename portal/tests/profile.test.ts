import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { profileCompleteness } from "@/lib/server/profile";
import { localDir } from "@/lib/server/store";

const profile = {
  version: 1,
  identity: { legalName: "Smoke Tester", preferredName: "Smoke" },
  contact: { email: "smoke@example.com", phone: "+1 555 0100", location: "Remote" },
  links: {
    linkedin: { status: "answered", value: "https://linkedin.com/in/smoke" },
    github: { status: "answered", value: "https://github.com/smoke" },
    portfolio: { status: "prefer_not_to_disclose", value: null },
  },
  employment: { status: "answered", items: [{ company: "Smoke Co", title: "Engineer" }] },
  education: { status: "answered", items: [{ institution: "Smoke University" }] },
  skills: { status: "answered", items: ["TypeScript", "Node.js"] },
  preferences: {
    targetRoles: ["Backend Engineer"],
    locations: ["Remote"],
    availability: { status: "answered", value: "Immediately" },
  },
  sensitive: {
    workAuthorization: { status: "answered", value: "Authorized" },
    sponsorship: { status: "not_applicable", value: null },
    criminalHistory: { status: "answered", value: "No" },
    disability: { status: "prefer_not_to_disclose", value: null },
    veteranStatus: { status: "prefer_not_to_disclose", value: null },
    eeoDemographics: { status: "prefer_not_to_disclose", value: null },
  },
};

describe("profile completeness", () => {
  it("counts confirmed sections and plain values", () => {
    fs.mkdirSync(localDir, { recursive: true });
    fs.writeFileSync(path.join(localDir, "profile.json"), JSON.stringify(profile));
    const result = profileCompleteness(profile);
    expect(result.sections.identity).toBe("ok");
    expect(result.sections.contact).toBe("ok");
    expect(result.sections.skills).toBe("ok");
    expect(result.sections.employment).toBe("ok");
    expect(result.sections.sensitive).toBe("ok");
    expect(result.answered).toBe(result.total);
  });

  it("marks a missing required value incomplete", () => {
    const partial = { ...profile, contact: { ...profile.contact, email: "" } };
    expect(profileCompleteness(partial).sections.contact).toBe("incomplete");
  });
});
