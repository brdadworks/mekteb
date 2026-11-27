// @vitest-environment jsdom
import React, { StrictMode } from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import Kible from "./Kible";

vi.mock("@ionic/react", async () => {
  const { forwardRef } = await vi.importActual<typeof import("react")>("react");
  return {
    IonContent: forwardRef<HTMLDivElement, React.PropsWithChildren>(
      ({ children }, ref) => <div ref={ref}>{children}</div>
    ),
  };
});
vi.mock("../../components/Header", () => ({ default: () => null }));
vi.mock("../../components/Kible/Harita", () => ({
  default: ({ active }: { active: boolean }) => (
    <output aria-label="Sensor durumu">{active ? "active" : "inactive"}</output>
  ),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Kible IonNav lifecycle", () => {
  it("pauses a retained page on leave and resumes it on re-entry", () => {
    const { container } = render(
      <div className="ion-page">
        <Kible />
      </div>
    );
    const page = container.querySelector(".ion-page")!;
    const status = screen.getByLabelText("Sensor durumu");
    expect(status.textContent).toBe("active");

    // IonNav dispatches these on its host div; the React page stays mounted.
    act(() => {
      page.dispatchEvent(new Event("ionViewWillLeave"));
    });
    expect(status.textContent).toBe("inactive");
    expect(screen.getByLabelText("Sensor durumu")).toBe(status);

    act(() => {
      page.dispatchEvent(new Event("ionViewWillEnter"));
    });
    expect(status.textContent).toBe("active");
  });

  it("removes both host listeners on unmount, including StrictMode effect replay", () => {
    const page = document.createElement("div");
    page.className = "ion-page";
    document.body.append(page);
    const add = vi.spyOn(page, "addEventListener");
    const remove = vi.spyOn(page, "removeEventListener");
    const { unmount } = render(
      <StrictMode>
        <Kible />
      </StrictMode>,
      { container: page }
    );
    act(() => {
      page.dispatchEvent(new Event("ionViewWillLeave"));
    });
    expect(screen.getByLabelText("Sensor durumu").textContent).toBe("inactive");
    unmount();

    for (const type of ["ionViewWillEnter", "ionViewWillLeave"]) {
      const registrations = add.mock.calls.filter(([event]) => event === type);
      const removals = remove.mock.calls.filter(([event]) => event === type);
      expect(registrations.length).toBeGreaterThan(0);
      expect(removals).toHaveLength(registrations.length);
      for (const [, listener] of registrations) {
        expect(removals.some(([, removed]) => removed === listener)).toBe(true);
      }
    }
    page.remove();
  });
});
