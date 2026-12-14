import { describe, expect, it } from "vitest";
import { aircraftIconKind, callsignsForFlightNumber, flightNumberForCallsign } from "./utils";
import { aircraftManufacturer, aircraftModel, airlineBadge, airlineLogo } from "./aircraftIdentity";

describe("sourced airline and aircraft catalogue", () => {
  it("resolves reassigned codes to the current operator, in both directions", () => {
    for (const [iata, operator] of [["AZ", "ITY"], ["VF", "TKJ"], ["VJ", "VJC"], ["V7", "VOE"], ["QP", "AKJ"], ["JA", "JAT"], ["SN", "BEL"], ["VL", "LHX"]]) {
      expect(callsignsForFlightNumber(`${iata}123`)).toContain(`${operator.toLowerCase()}123`);
      expect(flightNumberForCallsign(`${operator}123`)).toBe(`${iata}123`);
      expect(airlineLogo({ callsign: `${operator}123` })).toContain(`${iata}.png`);
    }
    expect(airlineLogo({ callsign: "AZA123" })).toBeNull();
    expect(airlineLogo({ callsign: "VLU123" })).toBeNull();
  });
  it("uses reviewed operator logos even when the ticket code is shared or the CDN has a placeholder", () => {
    expect(airlineLogo({ callsign: "SWA123" })).toBe("/airline-logos/WN.png");
    expect(airlineLogo({ callsign: "CLX123" })).toBe("/airline-logos/CV.svg");
    expect(airlineLogo({ callsign: "TVS123" })).toBe("/airline-logos/QS.svg");
    expect(airlineLogo({ callsign: "HOP72QH" })).toBe("/airline-logos/operators/HOP.png");
    for (const operator of ["UPS", "FDX", "ABR", "ENY", "RPA", "VTE", "EDV", "WMT"]) {
      expect(airlineLogo({ callsign: `${operator}123` })).toBe(`/airline-logos/operators/${operator}.png`);
    }
    expect(airlineLogo({ callsign: "JDL123" })).toBe("/airline-logos/operators/JDL.png");
    expect(airlineLogo({ callsign: "CSW123" })).toBe("/airline-logos/operators/CSW.png");
    expect(airlineBadge({ callsign: "CSW123" })?.text).toBe("CSW");
    expect(airlineLogo({ callsign: "EJU123" })).toContain("U2.png");
  });
  it("resolves bundled ICAO logos without requiring an IATA code", () => {
    expect(airlineLogo({ callsign: "ADB123" })).toBe("/airline-logos/operators/ADB.png");
    expect(airlineLogo({ callsign: "", airline_code: "ADB" })).toBe("/airline-logos/operators/ADB.png");
    expect(airlineLogo({ callsign: "ZZZ123" })).toBeNull();
    expect(airlineLogo({ callsign: "AFR123" })).toContain("AF.png");
  });
  it("resolves reviewed regional and cargo operators by their operating ICAO codes", () => {
    for (const operator of ["CFE", "EFW", "GJS", "TZP", "TTW", "CSG", "EAI", "VOZ"]) {
      expect(airlineLogo({ callsign: `${operator}123` })).toBe(`/airline-logos/operators/${operator}.png`);
    }
    expect(airlineLogo({ callsign: "NAK123" })).toBeNull();
    expect(airlineBadge({ callsign: "NAK123" })).toBeNull();
  });
  it("omits all branding for registrations, unidentified aircraft and non-airline operators", () => {
    for (const flight of [
      { callsign: "  afr123 ", registration: "AF-R123", airline_code: "AFR" },
      { callsign: "FHABC", registration: "F-HABC", airline_code: "AFR" },
      { callsign: "N123AB", airline_code: "AFR" },
      { callsign: "AFR-TEST", airline_code: "AFR" },
      { callsign: "ZZZ123", airline_code: "AFR" },
      { callsign: "", airline_code: "ZZZ" },
      { callsign: "AFR123", military: true },
      { callsign: "RCH123" },
      { callsign: "BOE123" },
    ]) {
      expect(airlineLogo(flight), flight.callsign).toBeNull();
      expect(airlineBadge(flight), flight.callsign).toBeNull();
    }
    expect(airlineLogo({ callsign: "AFR123", registration: "F-GKXY" })).toContain("AF.png");
  });
  it("identifies sourced type families without confusing business jets with regional airliners", () => {
    expect(aircraftModel("pc24")).toBe("Pilatus PC-24");
    expect(aircraftModel("GL7T")).toBe("Bombardier Global 7500 / 8000");
    expect(aircraftManufacturer(aircraftModel("FA8X"))).toBe("Dassault");
    expect(aircraftManufacturer(aircraftModel("C919"))).toBe("COMAC");
    for (const type of ["PC24", "C25M", "C700", "FA8X", "GL7T"]) expect(aircraftIconKind({ aircraft_type: type })).toBe("small");
    for (const type of ["H160", "EC45", "B429"]) expect(aircraftIconKind({ aircraft_type: type })).toBe("helicopter");
    expect(aircraftIconKind({ aircraft_type: "TBM9" })).toBe("turboprop");
    expect(aircraftIconKind({ aircraft_type: "C919" })).toBe("airliner");
    expect(aircraftModel("ZZZZ")).toBeNull();
  });
});
