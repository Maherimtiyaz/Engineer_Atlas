---
id: lesson.ai.rag.chunking-and-pgvector
title: Chunking and a vector store in PostgreSQL
type: text
track: ai-engineering
topics: [Vector databases, Embeddings]
est_min: 55
objectives:
  - Split notes into chunks by structure (headings) first and size second, keeping each chunk's source as metadata.
  - Make ingestion safe to repeat by giving each chunk an id derived from its content.
  - Store vectors in PostgreSQL with pgvector and retrieve the top k chunks with a similarity score.
prerequisites: [lesson.ai.rag.embeddings-and-similarity, lesson.backend.data.sql-from-python]
real_world: >
  A RAG system is only as good as what it retrieves. Teams lose days to chunks cut in the middle of a
  sentence, answers that cannot say which file they came from, and duplicate chunks after every re-import.
  pgvector lets you keep vectors next to the rest of your data in the PostgreSQL you already run, with
  transactions, backups and SQL filters.
visual: |
  networks.md ──► split by heading ──► split long sections by size ──► chunks
                                                                          │
     id = sha256(source | heading | body)[:16]     (same text ──► same id) │
                                                                          ▼
  chunks table:  id │ source │ heading │ body │ embedding vector(256)
                                                       │
  question ──► embed ──► ORDER BY embedding <=> question LIMIT k ──► top k + score
visual_alt: >
  A Markdown file is split by headings, then long sections are split by size, giving chunks. Each chunk's id
  is a hash of its source, heading and body, so the same text always gets the same id. Chunks go into a table
  with columns id, source, heading, body and a 256-dimension embedding. A question is embedded and the table
  is ordered by cosine distance to it, returning the top k chunks with scores.
visual_caption: Chunk with structure, keep the source, and let the content decide the id.
references:
  - {resource: yt-campusx-rag, role: primary, note: "Hindi playlist on retrieval-augmented generation in practice; use it for document loading, splitting and vector stores."}
  - {resource: langchain-docs, role: secondary, note: "Its pages on text splitters and vector stores show the same ideas behind a library interface."}
  - {resource: postgresql-tutorial, role: deep, note: "Refresh tables, primary keys and queries if the SQL here is new."}
walkthrough: |
  # One-time setup on Ubuntu with PostgreSQL 16 (pgvector is a PostgreSQL extension):
  #   sudo apt install postgresql-16-pgvector
  #   sudo -u postgres psql -c "CREATE DATABASE rag_lesson OWNER lab"
  #   sudo -u postgres psql rag_lesson -c "CREATE EXTENSION vector"   # needs a superuser, once per database
  # pip install "psycopg[binary]"      embed.py is the file from the previous lesson.

  # chunks.py
  import hashlib
  import re


  def chunk_markdown(source: str, text: str, max_words: int = 40) -> list[dict]:
      """Split by headings first, then split long sections into pieces of at most max_words words."""
      chunks = []
      heading, lines = "(top)", []
      sections = []
      for line in text.splitlines():
          if re.match(r"#{1,6} ", line):            # a Markdown heading starts a new section
              sections.append((heading, lines))
              heading, lines = line.lstrip("#").strip(), []
          else:
              lines.append(line)
      sections.append((heading, lines))

      for heading, lines in sections:
          words = " ".join(lines).split()
          for start in range(0, len(words), max_words):
              body = " ".join(words[start:start + max_words])
              # The id depends only on the content, so re-ingesting the same note gives the same id.
              cid = hashlib.sha256(f"{source}|{heading}|{body}".encode()).hexdigest()[:16]
              chunks.append({"id": cid, "source": source, "heading": heading, "body": body})
      return chunks


  NOTE = """# TCP
  TCP is a reliable, ordered byte stream. A connection starts with a three-way
  handshake: SYN, SYN-ACK, ACK.

  ## Retransmission
  If an ACK does not arrive in time, the sender sends the segment again.

  # UDP
  UDP sends independent datagrams. There is no handshake and no retransmission,
  which makes it a good fit for DNS lookups and live video.
  """

  # store.py
  import psycopg

  from chunks import NOTE, chunk_markdown
  from embed import DIMS, toy_embed

  DSN = "postgresql://lab:lab@localhost:5432/rag_lesson"


  def to_pgvector(vec: list[float]) -> str:
      return "[" + ",".join(str(x) for x in vec) + "]"     # pgvector's text form: [1,0,2]


  def setup(conn: psycopg.Connection) -> None:
      conn.execute(f"""
          CREATE TABLE IF NOT EXISTS chunks (
              id        text PRIMARY KEY,
              source    text NOT NULL,
              heading   text NOT NULL,
              body      text NOT NULL,
              embedding vector({DIMS}) NOT NULL
          )""")
      # Approximate nearest-neighbour index for cosine distance.
      conn.execute("CREATE INDEX IF NOT EXISTS chunks_embedding_idx "
                   "ON chunks USING hnsw (embedding vector_cosine_ops)")


  def ingest(conn: psycopg.Connection, chunks: list[dict]) -> int:
      added = 0
      for c in chunks:
          cur = conn.execute(
              "INSERT INTO chunks (id, source, heading, body, embedding) "
              "VALUES (%s, %s, %s, %s, %s::vector) ON CONFLICT (id) DO NOTHING",
              (c["id"], c["source"], c["heading"], c["body"], to_pgvector(toy_embed(c["body"]))),
          )
          added += cur.rowcount                       # 0 when the chunk was already stored
      return added


  def retrieve(conn: psycopg.Connection, question: str, k: int = 3) -> list[tuple[str, str, float]]:
      # <=> is cosine distance (0 = same direction), so similarity = 1 - distance.
      rows = conn.execute(
          "SELECT id, heading, 1 - (embedding <=> %(q)s::vector) AS score "
          "FROM chunks ORDER BY embedding <=> %(q)s::vector LIMIT %(k)s",
          {"q": to_pgvector(toy_embed(question)), "k": k},
      ).fetchall()
      return [(cid, heading, round(score, 3)) for cid, heading, score in rows]


  if __name__ == "__main__":
      with psycopg.connect(DSN) as conn:
          setup(conn)
          chunks = chunk_markdown("networks.md", NOTE)
          print("first ingest added", ingest(conn, chunks))
          print("second ingest added", ingest(conn, chunks))
          for row in retrieve(conn, "what happens if an ACK is lost?"):
              print(row)

  # Output of python store.py on an empty database:
  # first ingest added 3
  # second ingest added 0        <- same content, same ids: nothing duplicated
  # ('ecd6e2edf07aa6bd', 'Retransmission', 0.283)
  # ('9597024043008011', 'TCP', 0.211)
  # ('5cf16b66b576640f', 'UDP', 0.14)
guided_exercise: >
  Run `store.py` twice and check that the second run adds nothing. Then, in a new script, ingest
  `NOTE.replace("in time", "within the timeout")` and count rows per heading with
  `SELECT heading, count(*) FROM chunks GROUP BY heading`. The edit adds 1 chunk, and the Retransmission
  heading now has 2 rows: the old text is still there and can still be retrieved. Content ids stop
  duplicates, but they do not remove stale chunks. Finally, in psql run `SET enable_seqscan = off;` and then
  `EXPLAIN SELECT id FROM chunks ORDER BY embedding <=> (SELECT embedding FROM chunks LIMIT 1) LIMIT 3;` to
  see `Index Scan using chunks_embedding_idx`. With only a few rows PostgreSQL normally prefers a plain scan,
  which is why you switch that off for the experiment.
independent_exercise: >
  Write `replace_source(conn, source, chunks)` that, in one transaction, deletes the chunks of that source
  whose id is not in the new list (`DELETE ... WHERE source = %s AND NOT (id = ANY(%s))`) and then ingests the
  new chunks. Re-run the edit from the guided exercise with it and show that each heading has exactly one
  row. Then add a `source` filter to `retrieve` so a question can be limited to one file.
quiz:
  - id: q.rag.5
    stem: Why split notes by headings before splitting by size?
    options: ["Headings make the vectors shorter", "A section under one heading is usually about one thing, so the chunk stays on one topic and its heading is useful metadata", "PostgreSQL cannot store long text", "Embedding models reject text without a heading"]
    answer: 1
    explanation: Cutting by size alone can join the end of one topic to the start of the next, which blurs the chunk's vector and its citation.
  - id: q.rag.6
    stem: Each chunk's id is a hash of its source, heading and body, and inserts use `ON CONFLICT (id) DO NOTHING`. What happens when you ingest the same unchanged file twice?
    options: ["Every chunk is stored twice", "The second run adds nothing, because every id already exists", "The second run replaces all vectors", "PostgreSQL raises an error and the run stops"]
    answer: 1
    explanation: Same content gives the same id, so the insert is skipped. That makes ingestion safe to repeat.
  - id: q.rag.7
    stem: In pgvector, `embedding <=> query` returns the cosine distance. Which query returns the three most similar chunks?
    options: ["`ORDER BY embedding <=> query DESC LIMIT 3`", "`ORDER BY embedding <=> query LIMIT 3`", "`WHERE embedding = query LIMIT 3`", "`ORDER BY id LIMIT 3`"]
    answer: 1
    explanation: Distance is 0 for the same direction, so the smallest distances are the best matches. Similarity is 1 minus the distance.
  - id: q.rag.8
    stem: What does an HNSW index on the embedding column trade away to make search fast on large tables?
    options: ["Nothing; it always returns the exact nearest neighbours", "A little recall - it is approximate and can occasionally miss a true nearest neighbour", "The ability to store more than 100 rows", "Transactions on the table"]
    answer: 1
    explanation: HNSW is an approximate nearest-neighbour index. Without an index the search is exact but reads every row.
assignment: >
  Ingest your own notes (a folder of Markdown files, or the export from the Lab) into a pgvector table using
  `chunk_markdown`, `replace_source` and `toy_embed`. Write a small script that prints the top 3 chunks with
  source, heading and score for any question. This is milestones 1 and 2 of the "ask my notes" capstone,
  with the toy embedding standing in until you choose a real model.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Chunking with metadata

You embed chunks, not whole files: a vector for a 20-page file is an average of everything in it, and an
answer needs a passage you can quote. Split by structure first (headings, then paragraphs), and only then by
size, so each chunk stays on one topic. Keep the source file and heading with every chunk; without them you
cannot cite where an answer came from. Chunk size is a setting to measure later, not a fixed rule.

## Safe re-ingestion

Notes change, and you will re-run ingestion many times. A random id per chunk creates duplicates on every
run. An id computed from the chunk's own content (a hash of source, heading and body) makes the insert
idempotent: `ON CONFLICT (id) DO NOTHING` skips what is already stored. When a file changes, delete the
chunks of that file that are no longer produced, in the same transaction as the new inserts.

## Vectors in PostgreSQL

pgvector adds a `vector(n)` column type and distance operators: `<=>` is cosine distance, `<->` is Euclidean
distance and `<#>` is negative inner product. `ORDER BY embedding <=> query LIMIT k` gives the k nearest
chunks; report `1 - distance` as the score. Without an index PostgreSQL compares the question with every row,
which is exact and fine for a few thousand chunks. An HNSW index makes large tables fast but is approximate,
so it can miss a true neighbour; check your hit rate after adding one. Because it is still PostgreSQL, you
can filter by source or user in the same query.
