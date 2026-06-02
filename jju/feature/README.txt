FEATURED CURATOR LAB EASY

YES, it needs access to the books and covers.

Put this tool in one of two places:

OPTION A, easiest:
Copy these files into your JJ University project root so it can see:
  public/books.json
  public/books/
  public/covers/

Then run:
  npm install
  $env:ANTHROPIC_API_KEY="paste_key_here"
  node server.mjs

Open:
  http://127.0.0.1:4175

OPTION B:
Keep this as a separate folder, but copy your assets into:
  featured-curator-lab-easy/public/books.json
  featured-curator-lab-easy/public/books/
  featured-curator-lab-easy/public/covers/

BUTTONS:
- Check assets: verifies it can see books.json, EPUBs, covers, and Claude key.
- Auto-load public/books.json: loads your catalog directly.
- Run 5-book test: sends only top 5 books to Claude.
- Run full catalog: sends every loaded book to Claude. This can take time and cost money.
- Write public/featured.json: writes only the ID order to public/featured.json.
- Export browser featured.json: downloads the current order.

It never edits books.json.