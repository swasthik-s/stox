# STOX ZPL Studio — Integration Specification

> **Purpose:** Add a full ZPL label editor/designer as a first-class module inside the existing STOX application. This is an integration task, not a new standalone application or repository.
>
> **Existing app:** https://github.com/swasthik-s/stox  
> **Zebra command reference:** https://docs.zebra.com/us/en/printers/software/zpl-pg/c-zpl-zpl-commands.html  
> **Reference fixture:** `BARCODE-WITHOUT-RATE.prn` supplied by the product owner.

## 1. Product definition

ZPL Studio is a visual label designer and source editor inside STOX. It combines:

1. **Visual design canvas:** drag, drop, move, resize and configure label elements.
2. **Live ZPL source editor:** code on the left, live label preview on the right.
3. **Bidirectional synchronization:** visual edits generate ZPL; direct ZPL edits update the visual model/preview.
4. **Command catalogue:** searchable, structured catalogue of Zebra ZPL II commands, their parameters, documentation, examples, and support status.
5. **PRN template support:** import and export printer files while retaining unknown commands, custom placeholders and opaque trailing metadata.

The source editor and visual designer must represent one document, not two separate systems.

## 2. Mandatory integration constraints

The current repository is already an application. Extend it in place.

Repository facts inspected from `main`:

- Next.js 15.5.x, React 19, TypeScript 5.9.
- Tailwind CSS 4.
- HeroUI v3 via `@heroui/react` and `@heroui/styles`.
- Lucide React.
- App entry point: `app/page.tsx`.
- Shared navigation: `components/AppSidebar.tsx`.
- Module selection and conditional page rendering live in `app/page.tsx`.
- Shared app types live in `lib/types.ts`.
- Existing modules are under `components/`.
- Existing global theme tokens and styles live in `app/globals.css`.
- Node 22 is required.
- Current checks: `npm run lint`, `npm run typecheck`, `npm run build`.

### Do not

- Create a new Next.js project, standalone application, repository or deployment.
- Replace the STOX app shell or redesign the whole app.
- Add a second sidebar or unrelated navigation system.
- replace HeroUI with shadcn/ui.
- Replace Tailwind CSS 4 or downgrade React / Next.
- Break existing modules, roles, global search, themes, persistence or navigation.
- Add a database/backend requirement for the MVP.
- Change the existing product Item type to store label layout objects.
- Save or mutate Item Master data as a side effect of designing a label.

### Required integration

Add a new module named **ZPL Studio** in the existing sidebar navigation, under a logical group such as **TOOLS** or **OPERATIONS TOOLS**. Add the matching value to `ModuleName`, `NAV_ITEMS`, `GROUPS`, `MODULE_EYEBROW`, and the render switch in `app/page.tsx`. Follow the existing `SidebarNav`, `MobileSidebar`, `PageHeader`, HeroUI and theme conventions.

Before editing, inspect the complete current files and follow existing patterns. Keep changes scoped. Do not rewrite `app/page.tsx` wholesale.

## 3. Main UX

### 3.1 Primary workspace

Desktop-first, full-height workspace inside STOX's existing content shell. A split view is the primary experience:

- **Left:** Monaco editor with ZPL syntax highlighting, line numbers, diagnostics and search.
- **Right:** label preview rendered from the current ZPL document.
- **Toolbar:** New, Open PRN/ZPL, Save/Download, Undo, Redo, zoom, fit, DPI/printer profile, toggle Design/Code/Split.
- **Status bar:** file state, parser diagnostics, label width/height in dots, configured DPI, selected object, preview status.

The split divider must be draggable/resizable. The user can select:
- Split: code left, preview right.
- Design: canvas and element controls.
- Code: source editor as the main workspace.

Do not make a separate standalone product landing page.

### 3.2 Design mode canvas

Design mode has:
- Central white label canvas with rulers and optional grid.
- Left component palette grouped by Text, Barcode, Shapes, Lines, Images/Graphics and Data Fields.
- Right properties inspector for the selected object.
- Toolbar for select, pan, zoom, fit, grid and snap.
- Clear selected-object bounding box and resize handles.
- Keyboard nudging and delete/duplicate.
- Drag palette elements onto the canvas.
- Drag existing elements to reposition.
- Resize supported objects using handles.
- Selection and multi-selection where practical.

Palette components:
- Text
- Barcode (Code 128 first; later Code 39, EAN/UPC, QR, Data Matrix, PDF417 etc.)
- Rectangle / filled rectangle / box
- Horizontal and vertical line
- Circle / ellipse
- Image / graphic
- Variable / placeholder field
- Optional static text blocks

Each element must expose applicable properties such as x/y, width/height, rotation, text, font family/type, font height/width, alignment, line thickness, barcode symbology, barcode height, human-readable line and data source.

Use printer dots as the canonical unit. Show physical dimensions as a derived conversion using DPI.

### 3.3 Bidirectional editing and conflict rules

Use one canonical in-memory document representation (Document Model / AST) with source mapping.

- Visual action -> update Document Model -> regenerate ZPL -> update code editor.
- Code edit -> debounce -> parse ZPL -> update Document Model when supported -> render preview.
- Never keep a separate independently mutable visual state and code state.
- Preserve source slices/unknown commands and original file representation where possible.
- If a code edit cannot be represented by the visual model, retain the source as an opaque/unsupported node. Do not drop it.
- If a user edits an unsupported/opaque construct, warn before a visual operation that could reorder or invalidate it.
- Use a deterministic serializer. Do not rewrite the entire source into a canonical style on every keystroke.
- Keep editor cursor/selection stable when applying visual edits. Use targeted source edits or editor model transactions when possible.

## 4. ZPL command engine — comprehensive catalogue

Zebra's official ZPL Commands page is the normative documentation index:
https://docs.zebra.com/us/en/printers/software/zpl-pg/c-zpl-zpl-commands.html

It describes an alphabetical listing of ZPL II commands. The catalogue must include all commands listed on the official page, including both caret (`^`) and tilde (`~`) commands. This is a command knowledge/catalogue requirement, not a claim that every command can be rendered in a browser.

### 4.1 Do not hard-code a small subset

Build a command registry/data catalogue with one structured entry per official command. It must be possible to search, browse by category, inspect the syntax/parameters, open a Zebra documentation link, read examples, understand compatibility, and see whether the current parser/renderer supports it.

At minimum, seed the registry from the full official command index, including:
`^A`, `^A@`, `^B0` ... `^BZ`, `^CC`, `~CC`, `^CD`, `~CD`, `^CF`, `^CI`, `^CM`, `^CN`, `^CO`, `^CP`, `^CT`, `~CT`, `^CV`, `^CW`, `~DB`, `~DE`, `^DF`, `~DG`, `~DN`, `~DS`, `~DT`, `~DU`, `~DY`, `~EG`, `^FB`, `^FC`, `^FD`, `^FE`, `^FH`, `^FL`, `^FM`, `^FN`, `^FO`, `^FP`, `^FR`, `^FS`, `^FT`, `^FV`, `^FW`, `^FX`, `^GB`, `^GC`, `^GD`, `^GE`, `^GF`, `^GS`, `~HB`, `~HD`, `^HF`, `^HG`, `^HH`, `~HI`, `~HM`, `~HQ`, `~HS`, `^HT`, `~HU`, `~HV`, `~HW`, `^HY`, `^HZ`, `^ID`, `^IL`, `^IM`, `^IS`, `~JA`, `^JB`, `~JB`, `~JC`, `~JD`, `~JE`, `~JF`, `~JG`, `^JH`, `^JI`, `~JI`, `~JJ`, `~JL`, `^JM`, `~JN`, `~JO`, `~JP`, `~JQ`, `~JR`, `^JS`, `~JS`, `^JT`, `^JU`, `^JW`, `~JX`, `^JZ`, `~KB`, `^KD`, `^KL`, `^KN`, `^KP`, `^KV`, `^LF`, `^LH`, `^LL`, `^LR`, `^LS`, `^LT`, `^MA`, `^MC`, `^MD`, `^MF`, `^MI`, `^ML`, `^MM`, `^MN`, `^MP`, `^MT`, `^MU`, `^MW`, `^PA`, `^PF`, `^PH`, `~PH`, `~PL`, `^PM`, `~PM`, `^PN`, `^PO`, `^PP`, `~PP`, `^PQ`, `~PR`, `^PR`, `~PS`, `^PW`, `~RO`, `^SC`, `~SD`, `^SE`, `^SF`, `^SI`, `^SL`, `^SN`, `^SO`, `^SP`, `^SQ`, `^SR`, `^SS`, `^ST`, `^SX`, `^SZ`, `~TA`, `^TB`, `^TO`, `~WC`, `^WD`, `~WQ`, `^XA`, `^XB`, `^XF`, `^XG`, `^XS`, `^XZ`, `^ZZ`.

Treat this list as a seed index, not a substitute for checking the live official index. The coding agent must verify the full current list against the Zebra page and record the last verification date and source URL in the repository.

### 4.2 Command registry schema

Implement strongly typed metadata. Example:

```ts
type ZplCommandKind = "format" | "field" | "text" | "barcode" |
  "graphics" | "geometry" | "print" | "media" | "configuration" |
  "host" | "storage" | "rfid" | "other";

type SupportLevel = "full" | "partial" | "parse-only" |
  "preserved-only" | "unsupported";

interface ZplCommandDefinition {
  id: string;                 // e.g. "^FO"
  name: string;               // Field Origin
  kind: ZplCommandKind;
  prefixes: ("^" | "~")[];
  syntax: string;
  summary: string;
  parameters: ZplParameterDefinition[];
  defaults?: Record<string, string | number | boolean | null>;
  values?: Record<string, string[]>;
  examples: string[];
  officialDocsUrl: string;
  support: {
    tokenize: SupportLevel;
    parse: SupportLevel;
    serialize: SupportLevel;
    render: SupportLevel;
    visualEdit: SupportLevel;
  };
  notes?: string[];
  modelImpact: "geometry" | "field" | "print-only" | "printer-state" | "host-action" | "unknown";
  printerFamilies?: string[];
  firmwareNotes?: string[];
}
```

Parameter metadata should describe:
- Name and position.
- Required or optional.
- Type: integer, decimal, enum, string, coordinate, data, byte sequence.
- Allowed values/range.
- Default.
- Description.
- Whether omitted/trailing comma has meaning.
- Whether it consumes raw field data or changes parser state.

### 4.3 Command documentation data source

Use Zebra's official docs as the authority for semantics, syntax, parameter meanings, defaults and examples. Do not scrape documentation at runtime in the browser.

Create a reproducible development-time documentation import/update script or a checked-in generated catalogue. Do not assume every official page exposes the same HTML shape; validate extraction, review generated output, and store provenance. Include a manual override layer for commands the source parser cannot extract robustly.

Each command detail panel should contain:
- Command and human name.
- Summary.
- Exact syntax.
- Parameter table.
- Defaults and allowed values.
- Official documentation link.
- Example code.
- Current application support matrix.
- Known model/firmware caveats.

The catalogue must not claim that “listed” means “renderable”. Separately track catalogued, tokenized, parsed, serialized, rendered and visually editable capabilities.

### 4.4 Command categories

At minimum:
- Format control
- Field commands
- Text and fonts
- Barcodes
- Graphics and images
- Label geometry
- Print control
- Media and sensors
- Serialization / variable data
- Real-time clock
- Memory and storage
- Printer configuration
- Host status and queries
- Network / wireless
- RFID
- Other / model-specific

### 4.5 Runtime support semantics

The editor must preserve every command even if it cannot render or execute it.

For each command define support independently:
- Tokenizer support
- Parser/state support
- Serializer preservation
- Visual renderer support
- Visual editor support
- Printer-only / host-only semantics

For example, a printer status query or printer reset command does not draw anything on the label. Display it in code and catalogue, preserve it, and mark it as printer/host operation—not as a rendering failure. Commands that affect printer hardware state must never execute automatically just because a file is opened or previewed.

## 5. Canonical document model and ZPL compiler

Create an explicit pipeline:

`Original bytes -> decoded source -> tokenizer -> parser/AST -> semantic model -> SVG preview`

Visual editing follows:

`Canvas operation -> semantic model update -> ZPL serializer -> source editor update`

Direct code editing follows:

`Code edit -> tokenizer/parser -> semantic model update when possible -> SVG preview`

Recommended types:

```ts
interface ZplDocument {
  id: string;
  source: string;
  originalBytes?: Uint8Array;
  encoding: string;
  lineEnding: "\n" | "\r\n" | "\r";
  prefix: string; // active command prefix, initially "^"
  controlPrefix: string; // initially "~"
  formats: ZplFormat[];
  trailingOpaqueSegments: OpaqueSegment[];
  diagnostics: ZplDiagnostic[];
}

interface ZplFormat {
  id: string;
  commands: ZplNode[];
  widthDots?: number;
  heightDots?: number;
}

type ZplNode =
  | TextFieldNode
  | BarcodeNode
  | ShapeNode
  | ImageNode
  | RawCommandNode
  | OpaqueSegmentNode
  | StateCommandNode;

interface BaseNode {
  id: string;
  sourceRange?: { start: number; end: number };
  rawSource?: string;
  x?: number;
  y?: number;
  rotation?: 0 | 90 | 180 | 270;
  editable: boolean;
}

interface TextFieldNode extends BaseNode {
  type: "text";
  text: string;
  font: string;
  fontHeight?: number;
  fontWidth?: number;
  alignment?: string;
}

interface BarcodeNode extends BaseNode {
  type: "barcode";
  symbology: string;
  data: string;
  moduleWidth?: number;
  barHeight?: number;
  humanReadable?: boolean;
}

interface ShapeNode extends BaseNode {
  type: "rectangle" | "circle" | "line";
  width?: number;
  height?: number;
  thickness?: number;
  color?: "black" | "white";
}

interface RawCommandNode extends BaseNode {
  type: "raw-command";
  commandId: string;
  parameters: string[];
}

interface OpaqueSegmentNode extends BaseNode {
  type: "opaque";
  raw: string;
  reason: string;
}
```

The model above is an architectural starting point; expand it to represent command ordering, state scope, raw bytes, field data and command-specific information. Do not force commands into an incorrect generic schema.

## 6. Parser/tokenizer requirements

Do not parse ZPL by splitting only on caret characters or lines. ZPL can be concatenated without newlines; command prefixes and delimiters can be changed; field data can contain escaped characters and embedded control-like text; several commands change parsing state. The parser must track current format, active prefixes, delimiter characters, field-data mode, command parameter parsing, and source offsets.

Requirements:
- Preserve exact source slices.
- Support multiple `^XA...^XZ` formats.
- Support initialization/configuration data before or between format blocks.
- Preserve unknown commands and opaque segments.
- Recognize raw field payloads and binary/graphic payloads without treating their internal bytes as command prefixes.
- Keep tilde and caret commands distinct.
- Support command-prefix changes such as `^CC` / `~CC` and control-prefix changes such as `^CT` / `~CT` according to Zebra documentation.
- Parse parameters according to each command definition; generic comma splitting alone is not enough.
- Produce source offsets for errors and editor navigation.
- Never execute host/printer commands during parsing or preview.

Parser must have unit tests for concatenated commands, no newline files, multiple formats, custom prefixes, field data containing prefix-like characters, `^FH` escapes, graphics payloads, unknown commands and non-ZPL trailing bytes.

## 7. Rendering engine

Use an internal SVG-based renderer for supported label-drawing commands. The renderer should be deterministic and safe to run in the browser. Keep parsing and rendering separate.

### Initial visual-rendering scope
- Label bounds: `^PW`, `^LL`, label home / top offsets and orientation commands where supported.
- Field positions: `^FO`, `^FT`, field orientation.
- Text: `^A`, `^A0`, `^CF`, field data, field blocks and supported alignment.
- Barcodes: implement Code 128 first; then additional symbologies. Use standards-compliant encoders, not decorative bars.
- Shapes: `^GB`, `^GC`, `^GD`, `^GE`.
- Graphics: later add graphic field and downloaded/recall graphics after defining payload handling.
- Inverse/reverse and rotation when supported.

DPI is a printer profile setting. Coordinates remain dots; physical size is derived: millimetres = dots × 25.4 / DPI. Use the correct model profile and printer configuration; do not infer that the `^JM` command means 203 DPI in every document without parsing Zebra's documented parameter semantics.

Render unsupported drawing commands as explicit warnings or placeholders, not fabricated content. Unknown/printer-only commands can be preserved without blocking supported object rendering.

A browser preview is an approximation of printer output until verified against the target printer/model/firmware. Make rendering differences visible in diagnostics. Never claim universal pixel-perfect fidelity without printer tests.

## 8. Visual component -> ZPL generation

Every palette component must map to a set of actual ZPL commands, inserted in a valid format context.

Examples (illustrative):
- Text: field positioning + font + field data + field separator.
- Barcode: position + barcode defaults + symbology command + field data + field separator.
- Rectangle: field positioning + graphic box command.
- Circle: field positioning + circle command.
- Line: field positioning + thin box/graphic command.
- Image: use an explicit supported image-to-ZPL pipeline; do not put browser URLs in ZPL or invent an image command.

The serializer must:
- Produce syntactically valid ZPL for the selected command/profile.
- Maintain stable element ordering.
- Generate unique internal node IDs (IDs are not emitted unless ZPL supports them).
- Escape field data safely according to active prefixes, character encoding and `^FH` rules.
- Preserve placeholders when bound as template variables.
- Include `^XA` and `^XZ` when generating a new format.
- Keep printer-configuration commands separate from label elements.
- Avoid serializing preview-only sample values into the saved template.
- Have snapshot and round-trip tests.

The app must support a template data-binding syntax for the user's existing placeholders, including:
- `<#barcode#zebra>`
- `<#itemname>`
- `<#packing>`
- `<#expiry>`
- `<#quantity>`

These are STOX/existing-label-software placeholders, not Zebra ZPL commands. Keep them intact in template source. Provide a preview-data editor to substitute sample values only in the preview. Make it clear that placeholder compatibility is supplied by the downstream label software, not Zebra firmware.

## 9. Existing PRN compatibility fixture

Use the supplied `BARCODE-WITHOUT-RATE.prn` as a permanent fixture. The known content includes:
- An initial printer setup format beginning with `^XA~TA000~JSN...` and ending with `^XZ`.
- Label block with `^LL0203`, `^PW305`, `^BY2,3,41`.
- A Code 128 field using `^FT50,125^BCN,,Y,N^FD>;<#barcode#zebra>^FS`.
- Text fields containing `<#itemname>`, `<#packing>`, `<#expiry>`.
- Print quantity `^PQ<#quantity>,0,1,Y`.
- Trailing opaque string `SYSTEM, NT AUTHORITY`.

Expected behavior:
1. Open the file without discarding any content.
2. Identify both format blocks.
3. Extract label dimensions from the label block.
4. Render the supported text/barcode fields using preview-only sample values.
5. Preserve all placeholders in source and export.
6. Preserve initial printer setup commands and trailing opaque data.
7. Exporting untouched source is byte-for-byte identical.
8. If a user drags/resizes an object, modify the necessary source/model region without silently deleting unrelated configuration or unknown data.

## 10. Official command-catalogue ingestion

Implement a checked-in command catalogue with a reproducible update workflow:
- Source index: official Zebra ZPL Commands URL above.
- Store command ID, command title, official URL, category, syntax, parameters, defaults, examples, summary, model/firmware notes and source verification date.
- Generate a report of missing or newly added commands compared with the official alphabetical index.
- Make manual edits/overrides possible.
- Add tests ensuring every command in the verified source index exists in the local catalogue.
- If an individual official command page is inaccessible to the importer, record it as needing manual enrichment. Do not fabricate parameter definitions.
- Never rely on browser-time scraping or third-party docs as the authority for Zebra command semantics.
- Build a command support matrix separately from the official catalogue.

Command catalogue can be searched from both code mode (autocomplete/help) and design mode (component palette / property inspector). Only commands suitable for visual design are draggable palette components; every command remains discoverable in the full command browser.

## 11. Suggested integrated file structure

Adapt to existing repository conventions. Do not create a new project root.

```text
app/
  page.tsx                         # existing app shell; add module registration only
components/
  ZplStudioView.tsx                # module entry view
  zpl-studio/
    ZplStudioWorkspace.tsx
    ZplToolbar.tsx
    ZplCodeEditor.tsx
    ZplPreviewPane.tsx
    ZplDesignCanvas.tsx
    ZplComponentPalette.tsx
    ZplPropertiesInspector.tsx
    ZplCommandBrowser.tsx
    ZplDiagnosticsPanel.tsx
    ZplPreviewDataEditor.tsx
    ZplRuler.tsx
    ZplCanvasElement.tsx
lib/
  zpl/
    types.ts
    tokenizer.ts
    parser.ts
    serializer.ts
    validator.ts
    source-map.ts
    document-model.ts
    command-registry.ts
    command-catalogue.ts
    command-catalogue.generated.ts
    command-catalogue-overrides.ts
    command-catalogue-validator.ts
    placeholders.ts
    printer-profiles.ts
    render/
      render-document.ts
      svg-builder.ts
      text-renderer.ts
      barcode-renderer.ts
      shapes-renderer.ts
    codegen/
      generate-text.ts
      generate-barcode.ts
      generate-shape.ts
      serialize-document.ts
    import/
      read-prn.ts
      preserve-bytes.ts
scripts/
  update-zpl-catalogue.ts
  verify-zpl-catalogue.ts
fixtures/
  zpl/
    BARCODE-WITHOUT-RATE.prn
tests/
  zpl/
    tokenizer.test.ts
    parser.test.ts
    serializer.test.ts
    catalogue.test.ts
    renderer.test.ts
    visual-codegen.test.ts
    roundtrip.test.ts
```

Use current path aliases and project test tooling if already present; do not add unnecessary dependencies.

## 12. Existing STOX data integration

The label editor should be useful with the existing STOX Item Master, but must remain independently usable.

Add an optional **Insert product data** action:
- Search/select an Item Master product.
- Map item name, primary barcode, alternate barcodes, pack size, category, selling price and expiry data when those values exist.
- Populate preview variables or template bindings.
- Do not alter the product record.
- Do not assume every item has every field.
- Allow users to choose which barcode relation/unit is printed.
- Handle multiple barcodes explicitly; do not silently choose a non-primary barcode.

Support template tokens, for example:
- STOX item name -> `<#itemname>`
- selected barcode -> `<#barcode#zebra>`
- packaging -> `<#packing>`
- expiry -> `<#expiry>`
- print quantity -> `<#quantity>`

Keep a mapping definition separate from Item Master types. Do not add ZPL fields to the global `Item` model.

A future capability may generate labels for selected Item Master rows or batches, but the first milestone only needs product-data insertion into the current label editor.

## 13. File IO and data integrity

Open:
- `.prn`, `.zpl`, `.txt`.
- Drag/drop and file picker.
- Keep original bytes, encoding, BOM and newline style where possible.
- Keep exact raw source alongside parsed structures.

Save:
- Download PRN / ZPL.
- Preserve unknown commands, printer configuration and opaque trailing content.
- Untouched file must be byte-identical.
- For modified files, use source-preserving edits or clearly documented serialization.
- Show unsaved changes.
- Confirm before discard/reset.
- Do not upload templates or product data to any remote service in MVP.

## 14. Printer profiles and safe operations

Add a profile selector (initially generic ZPL and Zebra ZT411 profile). Profile metadata may define DPI, supported features and optional firmware capability information. Do not hardcode that all Zebra printers behave identically.

Previewing or opening a file must never execute commands that change printer settings, reset the printer, query a device, change network settings, write RFID, or access printer storage.

Direct printer integration is explicitly out of scope for this feature's first release. If added later, it must be a separate, explicit user-triggered workflow with printer selection, confirmation, authorization and a local bridge or supported print integration. Browser preview is not printer execution.

## 15. Dependencies

First inspect the installed dependencies. The repo already has HeroUI v3, Tailwind 4 and Lucide. Add only the packages needed for:
- Monaco code editor.
- Canvas drag/drop/selection/resizing (choose a maintained React-friendly library after checking React 19 compatibility).
- Barcode encoding for preview.
- Unit/integration testing if no suitable test runner exists.

Do not install a full design-system replacement. Do not add a large graphics suite without a demonstrated need. Pin compatible versions and update the lockfile.

## 16. Implementation phases

### Phase 0 — Repo reconnaissance
- Read `package.json`, `app/page.tsx`, `components/AppSidebar.tsx`, `lib/types.ts`, theme CSS and module patterns.
- Identify exact page render dispatch and navigation conventions.
- Identify test tooling and dependency compatibility.
- Add no app-wide refactors.

### Phase 1 — Integrated module shell
- Add ZPL Studio module navigation and page.
- Build split code/preview shell using existing HeroUI.
- Add file open and source display.
- Add sample file and basic status.

### Phase 2 — File preservation + parser foundation
- Byte-preserving import/export.
- Tokenizer/parser with source offsets.
- Multiple format/configuration/trailing opaque segment handling.
- Preserve the supplied fixture exactly.

### Phase 3 — Command catalogue
- Verify the official Zebra command index.
- Generate local catalogue and documentation links.
- Build command browser/search/autocomplete.
- Support matrix and catalogue tests.

### Phase 4 — Preview renderer
- Implement dimensions, field geometry, text, Code 128 and primitive shapes.
- Handle placeholder preview values.
- Show warnings for unsupported render commands.
- Compare fixture output with reference/physical printer results where available.

### Phase 5 — Visual designer
- Palette drag/drop.
- Canvas selection, movement and resize.
- Properties inspector.
- Generate valid ZPL for each supported visual element.
- Code-to-model and model-to-code synchronization.
- Preserve unsupported source segments.

### Phase 6 — STOX Item Master context
- Product selector and data binding.
- Primary/alternate barcode choice.
- Product preview values.
- Generate label from selected product.
- No mutation of Item Master records.

### Phase 7 — QA and release
- Add parser, serializer, file round-trip, catalogue and UI tests.
- Run `npm run lint`, `npm run typecheck`, `npm run build`.
- Verify all existing STOX modules and light/dark theme.
- Document unsupported rendering commands and printer validation.

## 17. Definition of Done

MVP is complete when:
- ZPL Studio appears in STOX's existing sidebar and works on desktop/mobile navigation.
- No existing module or global layout is broken.
- The user can open the supplied PRN file.
- The left Monaco editor shows exact source.
- The right panel renders dimensions, supported text and Code 128.
- Preview data can substitute the user's placeholders without changing saved source.
- The user can switch to Design mode.
- User can drag a Text, Barcode, Rectangle and Line from the palette onto the canvas.
- User can move and resize supported elements.
- Every such visual edit updates generated ZPL and preview.
- Editing code updates the visual model for supported constructs.
- Unsupported commands remain preserved and visible in diagnostics/command browser.
- Catalogue includes every command in the verified official index, even when render support is not implemented.
- Command detail view links to the official Zebra documentation.
- Printer-only commands are catalogued but never automatically executed.
- Unmodified PRN export is byte-for-byte identical.
- Modified PRN retains unknown commands, original configuration and trailing opaque data.
- Optional Item Master data insertion does not mutate the product.
- Existing STOX lint, typecheck and build pass.

## 18. Coding-agent execution brief

Work directly in the existing checkout of `swasthik-s/stox`.

Before coding:
1. Inspect current main branch and working tree.
2. Read the existing module registration/rendering patterns.
3. Check current package versions and lockfile.
4. Locate or add the actual PRN fixture supplied by the product owner; if the agent cannot access it, ask for it or create a clearly labelled test fixture from the documented sample—not a fake claim that the real fixture has been tested.
5. Review the official Zebra command index and current programming guide.

Then implement in small, reviewable steps. Start with Phase 0 and Phase 1. Commit no sweeping app-wide rewrite. Keep the code editor, parser, command catalogue, document model, serializer and renderer as separate modules.

**Do not mark the work complete just because a mock preview is visible.** Visual code generation, source preservation, parser behaviour and file round-trip are core acceptance criteria.

## 19. References

- Official Zebra ZPL Commands index: https://docs.zebra.com/us/en/printers/software/zpl-pg/c-zpl-zpl-commands.html
- Official Zebra Programming Guide / ZPL II: https://www.zebra.com/content/dam/support-dam/en/documentation/unrestricted/guide/software/zpl-zbi2-pg-en.pdf
- Zebra command set support information: https://support.zebra.com/article/000021601
- STOX repository: https://github.com/swasthik-s/stox

**Documentation authority:** Use Zebra documentation for command syntax and printer semantics. Third-party renderers may be considered as implementation references or tests, not the authority for command behaviour.
