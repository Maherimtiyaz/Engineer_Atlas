---
id: lesson.sd.api-design
title: API design - resources, pagination, idempotency and versions
type: text
track: system-design
topics: [API design]
est_min: 50
objectives:
  - Model an API as resources with nouns in the path and HTTP methods for the actions.
  - Explain why offset pagination skips or repeats items when data changes, and build cursor pagination instead.
  - Make a retried POST safe with an idempotency key, and reject the same key sent with a different body.
  - Version an API so old clients keep working while new ones get a changed response.
prerequisites: [lesson.backend.fastapi.rest-and-errors, lesson.sd.design-interview-flow]
real_world: >
  An API is the part of a design that is hardest to change, because clients you do not control depend on it.
  Mobile networks drop responses, so clients retry; without idempotency a retry can charge a card twice.
  Feeds and order lists change while people scroll, so pagination must not repeat or skip items. Payment and
  commerce APIs commonly use idempotency keys and cursors for exactly these reasons.
visual: |
  GET  /v1/orders?limit=3                     ──► [7, 6, 5]   next_cursor = "before 5"
       (new order 8 arrives)
  GET  /v1/orders?limit=3&offset=3            ──► [5, 4, 3]   5 again: the list shifted
  GET  /v1/orders?limit=3&cursor=<before 5>   ──► [4, 3, 2]   WHERE id < 5: stable

  POST /v1/payments  Idempotency-Key: k-123  {4999} ──► 201 payment 1   (charge once, save response)
  POST /v1/payments  Idempotency-Key: k-123  {4999} ──► 201 payment 1   (replayed, no new charge)
  POST /v1/payments  Idempotency-Key: k-123  {1}    ──► 422             (same key, different body)
visual_alt: >
  Top, three list requests. The first page returns orders 7, 6 and 5. A new order 8 arrives. An offset-based
  second page returns 5, 4 and 3, repeating order 5, while a cursor-based second page asks for ids below 5 and
  returns 4, 3 and 2. Bottom, three payment requests with the same idempotency key. The first charges and
  returns 201; the identical retry replays the same 201 response without charging; a request with the same key
  and a different amount is rejected with 422.
visual_caption: Cursors make pages stable while data changes; idempotency keys make retries safe.
references:
  - {resource: fastapi-tutorial, role: supplementary, note: "Read the parts on path and query parameters and on headers, to build these endpoints in FastAPI."}
  - {resource: yt-gauravsen-system-design, role: supplementary, note: "Find the API design videos in the playlist."}
walkthrough: |
  # An API layer modelled in plain Python: cursor pagination, idempotency keys and versioning.
  import base64
  import hashlib
  import json

  orders: list[dict] = [{"id": i, "amount_cents": 1000 + i} for i in range(1, 8)]   # ids 1..7


  def newest_first() -> list[dict]:
      return sorted(orders, key=lambda o: o["id"], reverse=True)


  # --- Pagination: GET /v1/orders?limit=3&offset=... versus ?limit=3&cursor=...
  def page_by_offset(offset: int, limit: int) -> list[int]:
      return [o["id"] for o in newest_first()[offset:offset + limit]]


  def encode_cursor(last_id: int) -> str:            # opaque to the client
      return base64.urlsafe_b64encode(json.dumps({"before": last_id}).encode()).decode()


  def page_by_cursor(cursor: str | None, limit: int) -> tuple[list[int], str | None]:
      rows = newest_first()
      if cursor:
          before = json.loads(base64.urlsafe_b64decode(cursor))["before"]
          rows = [o for o in rows if o["id"] < before]      # SQL: WHERE id < :before ORDER BY id DESC
      ids = [o["id"] for o in rows[:limit]]
      return ids, (encode_cursor(ids[-1]) if len(rows) > limit else None)


  off_page1 = page_by_offset(0, 3)
  cur_page1, cursor = page_by_cursor(None, 3)
  orders.append({"id": 8, "amount_cents": 1008})    # a new order arrives between page requests
  off_page2 = page_by_offset(3, 3)
  cur_page2, _ = page_by_cursor(cursor, 3)
  print("offset pages:", off_page1, off_page2)
  print("cursor pages:", cur_page1, cur_page2)

  # --- Idempotency: POST /v1/payments with an Idempotency-Key header
  charges: list[int] = []                           # stands in for the card network
  saved: dict[str, tuple[str, int, dict]] = {}      # key -> (request fingerprint, status, response)


  def create_payment(idempotency_key: str, body: dict) -> tuple[int, dict]:
      fingerprint = hashlib.sha256(json.dumps(body, sort_keys=True).encode()).hexdigest()
      if idempotency_key in saved:
          old_fp, old_status, old_response = saved[idempotency_key]
          if old_fp != fingerprint:
              return 422, {"error": "idempotency key reused with a different body"}
          return old_status, old_response           # replay the first answer; no second charge
      charges.append(body["amount_cents"])
      response = {"payment_id": len(charges), "amount_cents": body["amount_cents"]}
      saved[idempotency_key] = (fingerprint, 201, response)  # real systems: same transaction as the payment
      return 201, response


  first = create_payment("k-123", {"amount_cents": 4999})
  retry = create_payment("k-123", {"amount_cents": 4999})      # client timed out and retried
  misuse = create_payment("k-123", {"amount_cents": 1})
  print("first:", first)
  print("retry:", retry, "| misuse:", misuse[0])


  # --- Versioning: /v1 keeps its old shape while /v2 adds a field
  def order_v1(o: dict) -> dict:
      return {"id": o["id"], "amount": o["amount_cents"] / 100}


  def order_v2(o: dict) -> dict:
      return {"id": o["id"], "amount_cents": o["amount_cents"], "currency": "INR"}


  ROUTES = {"/v1/orders/{id}": order_v1, "/v2/orders/{id}": order_v2}
  print({path: render(orders[0]) for path, render in ROUTES.items()})

  assert off_page1 == [7, 6, 5] and off_page2 == [5, 4, 3]     # 5 shown twice
  assert cur_page1 == [7, 6, 5] and cur_page2 == [4, 3, 2]     # no duplicate, no gap
  assert first[0] == 201 and retry == first and misuse[0] == 422
  assert charges == [4999]                                     # charged exactly once
  assert order_v1(orders[0]) == {"id": 1, "amount": 10.01}
  print("all checks passed")

  # Output:
  # offset pages: [7, 6, 5] [5, 4, 3]
  # cursor pages: [7, 6, 5] [4, 3, 2]
  # first: (201, {'payment_id': 1, 'amount_cents': 4999})
  # retry: (201, {'payment_id': 1, 'amount_cents': 4999}) | misuse: 422
  # {'/v1/orders/{id}': {'id': 1, 'amount': 10.01}, '/v2/orders/{id}': {'id': 1, 'amount_cents': 1001, 'currency': 'INR'}}
  # all checks passed
guided_exercise: >
  Run the script. Then delete order 6 (remove it from the list) between the two page requests instead of
  adding order 8, and print both kinds of second page. Offset pagination now skips an order; find which one.
  Next, make `create_payment` raise an exception after `charges.append` but before saving the key, retry,
  and see the double charge - this is why the payment and the saved key must be written in one database
  transaction.
independent_exercise: >
  Build the same three ideas as a FastAPI app with an in-memory store - `GET /v1/orders?limit=&cursor=`
  returning `{"items": [...], "next_cursor": ...}`, `POST /v1/payments` reading an `Idempotency-Key` header,
  and `GET /v2/orders/{id}` with the new shape. Test each with `TestClient`, including a retry and a reused
  key with a different body.
quiz:
  - id: q.sdapi.1
    stem: Which path follows resource-oriented REST style?
    options: ["POST /createOrder", "GET /getOrdersForUser?id=5", "GET /users/5/orders", "POST /orders/delete/9"]
    answer: 2
    explanation: Paths name resources (nouns); the HTTP method says what to do with them.
  - id: q.sdapi.2
    stem: Why can offset pagination show the same item twice?
    options: ["Offsets are rounded", "A row inserted before the current page shifts every later row down by one", "Databases return rows in random order", "Limits above 100 are not allowed"]
    answer: 1
    explanation: Offset counts positions, and positions change when data changes. A cursor remembers the last item seen instead.
  - id: q.sdapi.3
    stem: A client retries `POST /payments` with the same Idempotency-Key and the same body after a timeout. What should the server do?
    options: ["Charge again and return 201", "Return the saved response from the first request without charging again", "Return 500", "Return 404"]
    answer: 1
    explanation: The key identifies one intended operation. Replay its first result so a lost response never becomes a second charge.
  - id: q.sdapi.4
    stem: You need to change `amount` from a decimal number to integer cents. What keeps existing clients working?
    options: ["Change the field in place and tell clients", "Serve the new shape under /v2 and keep /v1 unchanged until clients move", "Return both shapes at random", "Rename the API"]
    answer: 1
    explanation: Removing or changing a field breaks clients. Adding a version lets old and new shapes live side by side.
assignment: >
  Write a short API section for the link-saving service - resource paths and methods, request and response
  bodies, cursor pagination for listing links, an idempotency rule for creating one, and your versioning plan.
  Implement the list endpoint with a cursor in your FastAPI project and test it while inserting rows.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Resources and methods

Name resources with nouns and nest them where ownership is clear: `/users/{id}/orders`. Use GET to read,
POST to create, PUT or PATCH to change and DELETE to remove, with the status codes from the REST lesson.
GET, PUT and DELETE are idempotent by definition: repeating them has the same effect. POST is not, which is
why it needs extra care.

## Pagination and idempotency

Never return an unbounded list. Offset pagination is simple but repeats or skips items when rows are added or
removed, and large offsets are slow because the database still walks past the skipped rows. Cursor pagination
returns an opaque token for "after this item" and the next query filters on an indexed column, so pages stay
stable and fast. For POST, accept an idempotency key from the client, store it with the result in the same
transaction as the change, and replay that result on a retry.

## Versioning

Adding a field is usually safe; removing or changing one is not. Put a version in the path (`/v1/...`) or a
header, keep old versions running while clients move, and announce a date when an old version stops. Keep
the stored data in one shape and convert it to each version's response at the edge, as `order_v1` and
`order_v2` do.
