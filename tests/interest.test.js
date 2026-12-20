import { it, expect, vi, afterEach } from "vitest";
import { interestStar } from "../extension/interest";
afterEach(() => vi.unstubAllGlobals());
function fixture(path, count = 1) {
  const button = {
    innerText: "",
    getClientRects: () => [1],
    classList: { contains: () => true },
    getAttribute: () => null,
    querySelector: () => ({ getAttribute: () => path }),
    click: vi.fn(),
  };
  vi.stubGlobal("location", {
    origin: "https://mypage.r-agent.com",
    pathname: "/joboffers/12",
  });
  vi.stubGlobal("document", {
    body: { innerText: "仕事内容" },
    querySelectorAll: () => Array(count).fill(button),
  });
  return button.click;
}
const outline = "M14.1971 9.38701L12.0005 4.70703";
it("only adds the matching outlined star once and keeps subsequent checks read-only", () => {
  const click = fixture(outline);
  expect(interestStar("11", true)).toBe("unknown");
  expect(interestStar("12", true)).toBe("clicked");
  expect(interestStar("12", false)).toBe("empty");
  expect(click).toHaveBeenCalledTimes(1);
});
it("never toggles a saved star or ambiguous controls", () => {
  for (const [path, n, status] of [
    ["M8.44676 7.57114", 1, "saved"],
    ["different", 1, "unknown"],
    [outline, 2, "unknown"],
  ]) {
    const click = fixture(path, n);
    expect(interestStar("12", true)).toBe(status);
    expect(click).not.toHaveBeenCalled();
  }
});

it("recognizes the observed solid icon without toggling it", () => {
  const click = fixture("M12.9057 1.92862C12.5458");
  expect(interestStar("12", true)).toBe("saved");
  expect(click).not.toHaveBeenCalled();
});

it("limits favorites to the selected job card and never retries a click during verification", () => {
  const click = fixture(outline);
  location.pathname = "/job_search";
  const star = document.querySelectorAll()[0];
  star.getAttribute = (k) => (k === "aria-label" ? "気になる" : null);
  document.links = [
    {
      pathname: "/joboffers/12",
      innerText: "年収",
      parentElement: { querySelectorAll: () => [star] },
    },
  ];
  expect(interestStar("13", true)).toBe("unknown");
  expect(interestStar("12", true)).toBe("clicked");
  expect(interestStar("12", false)).toBe("empty");
  expect(click).toHaveBeenCalledTimes(1);
});

import { canFavorite } from "../src/mypage";
it("blocks both direct and bulk favorites for applied jobs", () => {
  const job = { r_agent: { platform_id: "12", observed: "open" }, events: [] };
  expect(canFavorite(job)).toBe(true);
  expect(canFavorite({ ...job, status: "applied" })).toBe(false);
  expect(canFavorite({ ...job, events: [{ status: "applied" }] })).toBe(false);
  for (const observed of ["requested", "closed"])
    expect(canFavorite({ ...job, r_agent: { ...job.r_agent, observed } })).toBe(
      false,
    );
});

it("does not click an already applied detail page", () => {
  const click = fixture(outline);
  document.body.innerText = "応募済み\n仕事内容";
  expect(interestStar("12", true)).toBe("unavailable");
  expect(click).not.toHaveBeenCalled();
});

it("favorites only eligible S rows regardless of selection and deduplicates IDs", async () => {
  let handler;
  const sendMessage = vi.fn(async () => ({ saved: true }));
  const row = (id, grade, checked) => ({
    dataset: { favoriteGrade: grade },
    querySelector: (q) =>
      q.startsWith("input")
        ? checked
        : id
          ? { dataset: { interestId: id } }
          : null,
  });
  vi.stubGlobal("location", { origin: "http://127.0.0.1:5174" });
  vi.stubGlobal("chrome", { runtime: { sendMessage } });
  vi.stubGlobal("window", {
    addEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  });
  vi.stubGlobal("document", {
    documentElement: { dataset: {} },
    addEventListener: (_, cb) => (handler = cb),
    querySelectorAll: () => [
      row("11", "S", false),
      row("11", "S", true),
      row("12", "A", true),
      row(null, "S", false),
    ],
  });
  await import("../extension/bridge.js");
  await handler({
    isTrusted: true,
    target: {
      closest: () => ({
        hasAttribute: () => true,
        dataset: { interestBatch: "grade-s" },
      }),
    },
  });
  expect(sendMessage).toHaveBeenCalledTimes(1);
  expect(sendMessage).toHaveBeenCalledWith(
    expect.objectContaining({ id: "11", type: "save-interest" }),
  );
});
