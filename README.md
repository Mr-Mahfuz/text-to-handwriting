# InkNote Studio

A browser-based editor for readable handwritten-style study notes and printable notebook pages. The default paper, letter spacing, and box-and-arrow sample are inspired by the supplied operating-systems notes.

## Run locally

Use Node.js 20 or later. Run `npm run dev` and open [http://127.0.0.1:4173](http://127.0.0.1:4173). Run `npm run build` to create the static app in `dist`. There are no dependencies to install.

## Write and import

- Type in **Write** or select **Import photos** to extract editable text from JPG, PNG, and WebP. English, Bangla, and mixed-language OCR run in the browser. The OCR engine and its language files download when needed. Review the extracted text, especially handwriting and pages with overlapping ink or bleed-through.
- Use **Crop** next to an imported photo to insert an existing diagram. Use **Add figure** for an uploaded image, a freehand drawing, a flowchart, a line or bar graph, or a labeled triangle, rectangle, or circle.
- Figure descriptions use the supported shapes and syntax shown under **Use example**. Choose **Edit labels and layout** to refine a generated figure.
- Use the formatting buttons for headings, lists, simple equations, and tables. Equation syntax supports common symbols, simple fractions and roots, and numeric exponents or subscripts.

## Page styles and files

- The 20 handwriting faces use a shared custom stroke alphabet. Face settings and stable per-occurrence alternates change shape, stroke width, scale, lean, and baseline position. Custom glyphs cover English letters, digits, and common punctuation. Other scripts use system glyphs.
- Under **Page style → Paper**, choose **Photo** and upload a JPG, PNG, or WebP. **Fill page** covers the A4 page and can crop the edges. **Show entire photo** centers the full image. The background is saved with the draft and appears in previews and exports.
- Drafts and included figures are saved locally in IndexedDB. Original imported photos stay in memory until the page is closed.
- **Export** downloads all pages as a 300 dpi A4 PDF or the current page as a 300 dpi PNG.
- **Print** opens the browser's print dialog with all A4 notebook pages.
