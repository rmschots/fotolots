# Backups

## firestore-2026-12-19

The `pages/*` Firestore documents as they were before the contact, price and portfolio-type fields were filled in. The
code that came with those fields is commit `ce86e33`; the tag `before-ui-update-2026-12-19` marks master before it.

Each file is the document as the Firestore REST API returns it. To put one back, replace the live document's fields
with the saved ones, as a project owner:

```sh
page=contact   # home, portfolio, diensten, overMij or contact
jq '{fields}' "backups/firestore-2026-12-19/$page.json" |
  curl -X PATCH --data @- \
    -H "Authorization: Bearer $(gcloud auth print-access-token)" \
    -H "Content-Type: application/json" \
    "https://firestore.googleapis.com/v1/projects/fotolots/databases/(default)/documents/pages/$page"
```

Without an `updateMask` the PATCH replaces the whole document, so fields added later are removed as well.

To go back to the old code too, run `git revert ce86e33` and push to master. The old code ignores the new fields, so the
data can also stay as it is.
