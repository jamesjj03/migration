# Book Enricher Lab

This is a small local tool for inspecting and rerunning `public/books.json` enrichment.

## What you need

- Node.js installed.
- A `public` folder with:
  - `books.json`
  - `books/` containing EPUB files
  - `covers/` containing cover images

## How to use it

1. Put these files at the root of your project, next to your `public` folder:
   - `enrich-books.mjs`
   - `server.mjs`
   - `viewer/`

2. Open a terminal in that project folder.

3. Run:

   ```bash
   node enrich-books.mjs
   ```

   This creates:

   - `public/books.enriched.json`
   - `public/books.enriched.report.json`
   - `public/enrich-config.json`

4. Start the visual tool:

   ```bash
   node server.mjs
   ```

5. Open:

   ```text
   http://127.0.0.1:4174
   ```

## What the screen lets you do

- View all books, covers, tags, EPUB status, and filename fixes.
- Filter ready books, missing EPUBs, and fixed filenames.
- Drag books into a new order and save that order.
- See which matching weights were used.
- Adjust weights and rerun enrichment.
- Inspect the selected book's cover match, EPUB match, score, and candidate matches.

## Notes

- By default, rerun uses `public/books.json` as the source.
- Check `Use current order on rerun` if you want rerun to use `public/books.enriched.json` as the input.
- The tool does not delete your files.
- It writes updated output JSON files inside `public/`.
