import { it, expect } from "vitest";
import JSZip from "jszip";
import { updatePackage } from "../src/wordPackage.js";
import { locateFields } from "../src/locateFields.js";
import { validateLayout } from "../src/visualLayout.js";
import { wordLayoutServer } from "../wordLayoutServer.js";
import { Readable } from "node:stream";

it("preserves a table, photo, manual break, untouched XML and link styles", async () => {
  const pkg = new JSZip();
  const key = "word/document.xml";
  const rel = "word/_rels/document.xml.rels";
  const photo = "word/media/profile.jpg";
  const xml =
    '<w:document><w:tbl><w:tr><w:tc><w:r><w:t>Example</w:t><w:br/><w:t>Other</w:t></w:r></w:tc></w:tr></w:tbl><w:hyperlink r:id="rId1"><w:r><w:rPr/><w:t>a@example.com</w:t></w:r></w:hyperlink><w:drawing/><w:pageBreakBefore/></w:document>';
  pkg.file(key, xml);
  pkg.file(photo, "sample photo");
  pkg.file(
    rel,
    '<Relationships><Relationship Type="xyz/hyperlink" Id="rId1" Target="mailto:a@example.com"/></Relationships>',
  );
  const source = await pkg.generateAsync({ type: "uint8array" });
  expect(await updatePackage(source, {})).toBe(source);
  const changed = await JSZip.loadAsync(
    await updatePackage(source, {
      0: "東京 & <XYZ>\n研究",
      2: "b@example.com",
    }),
  );
  expect(await changed.file(key).async("string")).toBe(
    xml
      .replace(
        "<w:t>Example",
        '<w:t xml:space="preserve">東京 &amp; &lt;XYZ&gt;</w:t><w:br/><w:t xml:space="preserve">研究',
      )
      .replace("<w:t>a@", '<w:t xml:space="preserve">b@'),
  );
  expect(await changed.file(photo).async("string")).toBe("sample photo");
  expect(await changed.file(rel).async("string")).toContain(
    "mailto:b@example.com",
  );
  await expect(updatePackage(source, { 3: "x" })).rejects.toThrow();
  await expect(updatePackage(source, { 0: "bad\u0000" })).rejects.toThrow();
});
it("only anchors unambiguous text in reading order", () => {
  const map = (fields, values) =>
    locateFields(
      fields.map((text, id) => ({ text, id })),
      [
        {
          width: 210,
          height: 297,
          items: values.map((str, i) => ({
            str,
            width: 9,
            height: 10,
            transform: [10, 0, 0, 10, 12 + i * 11, 260],
          })),
        },
      ],
    ).map((f) => f.id);
  expect(map(["A", "B"], ["A", "B"])).toEqual([0, 1]);
  expect(map(["A", "X", "B"], ["A", "X", "X", "B"])).toEqual([0, 2]);
  expect(map(["A", "B"], ["AB"])).toEqual([]);
  expect(map(["学位", " fi", "Y"], ["1/2", "学位", "ﬁ", "Ｙ"])).toEqual([
    0, 1, 2,
  ]);
});
it("rejects extra pages and wrapped text inside a fixed-height row", () => {
  const r = { x: 10, y: 10, width: 100, height: 10 };
  const page = {
    width: 595,
    height: 842,
    fields: [{ id: 1, fixed: true, rects: [r] }],
  };
  expect(() => validateLayout([page], [page])).not.toThrow();
  expect(() => validateLayout([page], [page, page])).toThrow(/页数/);
  expect(() =>
    validateLayout(
      [page],
      [
        {
          ...page,
          fields: [{ id: 1, fixed: true, rects: [r, { ...r, y: 25 }] }],
        },
      ],
    ),
  ).toThrow(/行高/);
});
it("does not run a converter on arbitrary uploads or third-party requests", async () => {
  for (const origin of ["http://example.org", "http://127.0.0.1:5174"]) {
    const req = Object.assign(
      Readable.from([
        Buffer.from(
          JSON.stringify({
            digest: "0".repeat(64),
            source: "AA==",
            changes: {},
          }),
        ),
      ]),
      {
        method: "POST",
        socket: { remoteAddress: "127.0.0.1" },
        headers: {
          host: "127.0.0.1:5174",
          origin,
          "x-offerflow-layout": "1",
          "content-type": "application/json",
        },
      },
    );
    const res = { setHeader() {}, end() {} };
    await wordLayoutServer(req, res);
    expect(res.statusCode).toBe(403);
  }
});

it("fills an empty table paragraph without shifting edited run IDs", async () => {
  const pkg = new JSZip(),
    file = "word/document.xml";
  const orig =
    '<w:document><w:tbl><w:tr><w:tc><w:p><w:pPr><w:jc w:val="center"/></w:pPr></w:p></w:tc><w:tc><w:p><w:r><w:t>Qualification</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:document>';
  pkg.file(file, orig);
  const source = await pkg.generateAsync({ type: "uint8array" });
  const data = await updatePackage(source, { 50000: "2025", 0: "Example" });
  const xml = await (await JSZip.loadAsync(data)).file(file).async("string");
  expect(xml).toContain('center"/></w:pPr><w:r><w:t xml:space="preserve">2025');
  expect(xml).toContain(">Example</w:t>");
  await expect(updatePackage(source, { 50001: "2025" })).rejects.toThrow();
});
