import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { formatLanguages, parseLanguages } from "../../lib/languageList";
import { joinRegions, normalizeRegion, parseRegion } from "../../lib/regions";
import { ComboBox } from "./ComboBox";
import { LanguageMultiSelect } from "./LanguageMultiSelect";
import { RegionSelect } from "./RegionSelect";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, string>) =>
      opts?.name ? `${key}:${opts.name}` : key,
    i18n: { language: "en" },
  }),
}));

function RegionHarness({ initial, spy }: { initial: string; spy?: (v: string) => void }) {
  const [value, setValue] = useState(initial);
  return (
    <RegionSelect
      label="Region"
      value={value}
      onChange={(v) => {
        setValue(v);
        spy?.(v);
      }}
    />
  );
}

describe("regions helpers", () => {
  it("maps legacy values and orders codes canonically", () => {
    expect(normalizeRegion("NTSC-U")).toBe("NA");
    expect(normalizeRegion("pal, na")).toBe("NA/PAL");
    expect(joinRegions(["PAL", "NA"])).toBe("NA/PAL");
  });

  it("keeps values outside the vocabulary as unknown", () => {
    expect(parseRegion("NA/Mars")).toEqual({ codes: ["NA"], unknown: ["Mars"] });
  });
});

describe("languageList helpers", () => {
  it("reads both 'En,Fr' and lowercase 'es'", () => {
    expect(parseLanguages("En, Fr").codes).toEqual(["en", "fr"]);
    expect(parseLanguages("es").codes).toEqual(["es"]);
    expect(parseLanguages("English").unknown).toEqual(["English"]);
  });

  it("formats as title-cased comma list", () => {
    expect(formatLanguages(["en", "fr", "de"])).toBe("En,Fr,De");
  });
});

describe("RegionSelect", () => {
  it("shows the code with its name and checks the stored regions", () => {
    render(<RegionHarness initial="NA/PAL" />);
    expect(screen.getByRole("checkbox", { name: /NA.*regions.NA/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /JP.*regions.JP/ })).not.toBeChecked();
  });

  it("saves several regions joined in canonical order", async () => {
    const spy = vi.fn();
    render(<RegionHarness initial="PAL" spy={spy} />);
    await userEvent.click(screen.getByRole("checkbox", { name: /^NA/ }));
    expect(spy).toHaveBeenLastCalledWith("NA/PAL");
  });

  it("displays a legacy alias as its canonical code", () => {
    render(<RegionHarness initial="NTSC-J" />);
    expect(screen.getByRole("checkbox", { name: /^JP/ })).toBeChecked();
  });

  it("keeps an unknown stored value as a checked chip until removed", async () => {
    const spy = vi.fn();
    render(<RegionHarness initial="Mars" spy={spy} />);
    const chip = screen.getByRole("checkbox", { name: /Mars/ });
    expect(chip).toBeChecked();
    await userEvent.click(chip);
    expect(spy).toHaveBeenLastCalledWith("");
  });

  it("is operable with the keyboard and has no accessibility violations", async () => {
    const spy = vi.fn();
    const { container } = render(<RegionHarness initial="" spy={spy} />);
    await userEvent.tab();
    expect(screen.getByRole("checkbox", { name: /^NA/ })).toHaveFocus();
    await userEvent.keyboard(" ");
    expect(spy).toHaveBeenLastCalledWith("NA");
    expect(await axe(container)).toHaveNoViolations();
  });
});

function LanguageHarness({ initial, spy }: { initial: string; spy?: (v: string) => void }) {
  const [value, setValue] = useState(initial);
  return (
    <LanguageMultiSelect
      label="Languages"
      value={value}
      onChange={(v) => {
        setValue(v);
        spy?.(v);
      }}
    />
  );
}

describe("LanguageMultiSelect", () => {
  it("shows chips for the stored list and tolerates lowercase", () => {
    render(<LanguageHarness initial="es" />);
    expect(screen.getByText(/\(es\)/)).toBeInTheDocument();
  });

  it("adds a language and saves in catalog format", async () => {
    const spy = vi.fn();
    render(<LanguageHarness initial="En" spy={spy} />);
    await userEvent.selectOptions(screen.getByLabelText("Languages"), "fr");
    expect(spy).toHaveBeenLastCalledWith("En,Fr");
  });

  it("removes a chip", async () => {
    const spy = vi.fn();
    render(<LanguageHarness initial="En,Fr" spy={spy} />);
    await userEvent.click(screen.getByRole("button", { name: /ui.languageMulti.remove:.*\(en\)/ }));
    expect(spy).toHaveBeenLastCalledWith("Fr");
  });

  it("keeps a non-ISO legacy value visible", () => {
    render(<LanguageHarness initial="English" />);
    expect(screen.getByText("English")).toBeInTheDocument();
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<LanguageHarness initial="En,Fr" />);
    expect(await axe(container)).toHaveNoViolations();
  });
});

function ComboHarness(props: { initial: string; options?: string[]; fetch?: () => Promise<string[]> }) {
  const [value, setValue] = useState(props.initial);
  return (
    <ComboBox label="Publisher" value={value} onChange={setValue} options={props.options} fetchOptions={props.fetch} />
  );
}

describe("ComboBox", () => {
  it("lists every existing value even when one is preselected (no datalist filtering)", () => {
    render(<ComboHarness initial="Sega" options={["Nintendo", "Sega", "Capcom"]} />);
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(
      expect.arrayContaining(["Nintendo", "Sega", "Capcom"]),
    );
    expect(document.querySelector("datalist")).toBeNull();
  });

  it("shows a legacy value missing from the list as the current option", () => {
    render(<ComboHarness initial="Old Co" options={["Sega"]} />);
    expect(screen.getByLabelText("Publisher")).toHaveValue("Old Co");
  });

  it("loads options with fetchOptions", async () => {
    const fetch = vi.fn().mockResolvedValue(["Atari"]);
    render(<ComboHarness initial="" fetch={fetch} />);
    await waitFor(() => expect(screen.getByRole("option", { name: "Atari" })).toBeInTheDocument());
  });

  it("keeps working when fetchOptions fails", async () => {
    const fetch = vi.fn().mockRejectedValue(new Error("offline"));
    render(<ComboHarness initial="" options={["Sega"]} fetch={fetch} />);
    await act(async () => undefined);
    expect(screen.getByRole("option", { name: "Sega" })).toBeInTheDocument();
  });

  it("'Other...' reveals a text input to type a new value", async () => {
    render(<ComboHarness initial="" options={["Sega"]} />);
    await userEvent.selectOptions(screen.getByLabelText("Publisher"), "__custom__");
    const input = await screen.findByRole("textbox");
    await userEvent.type(input, "Zeta");
    expect(input).toHaveValue("Zeta");
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<ComboHarness initial="Sega" options={["Sega"]} />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
