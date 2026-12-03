# RESOURCE_CATALOGUE.md

All checks below were run on **2026-12-02** from this session:
- Web pages: `curl`, following redirects; HTTP status and final URL recorded.
- YouTube playlists: the oEmbed endpoint. It returns the owner and title for real playlists and fails for
  invented IDs (tested with a fake ID).
- GitHub repos: `git ls-remote`.

**Reachable is not the same as free.** "Free status" below comes from the provider's own page or the
research report, and is marked **[R]** until a person confirms it on the page (M3 acceptance criterion).

## 1. Assessment of the Deep Research report
| Finding | Evidence |
|---|---|
| Citation markers (e.g. "[31†L315-L324]") have no links attached; claims cannot be traced | `inputs/deep-research-report.md` |
| "All URLs were last verified in December 2026", but most entries give **no URL**, so the claim cannot be true for them | same |
| **GitHub Learning Lab** (`lab.github.com`) no longer resolves; its replacement is **GitHub Skills** | [V] `lab.github.com` connection failed; `skills.github.com` 200 |
| **Linux Journey** now redirects to a third party (`labex.io/linuxjourney`), which blocked the check | [V] 403 after redirect |
| **"Linux Academy (A Cloud Guru)"** is a defunct brand | [A] widely known; excluded |
| **LangSmith** is attributed to OpenAI; it is LangChain's product | [A] widely known; confirm on langchain.com at import |
| **MIT 6.0002** is listed as "spring 2019"; the OCW course found is **Fall 2016** | [V] OCW URL 200 |
| **scikit-learn "tutorial"** page returns 404; use Getting Started / User Guide | [V] 404 vs 200 |
| **"PortSwigger CN labs"** in the MVP list confuses web security with computer networks | report text |
| **Heroku** suggested for free deployment; Heroku removed its free tier in 2022 | [A] widely known; excluded |
| Not found / unverifiable: "NYU CS278 The Architecture of OS", "Aboulnaga's Data Management on GitHub", `langchain-agentic`, "Stanford CS324 multi-agent lectures", "Distill.pub on AI security", "Weaviate modules for ML monitoring", "OpenAI Guardrails library" | No URL given; excluded until a URL is produced and verified |
| Duplicates: MIT Missing Semester (3 times), OverTheWire Bandit (2 times) | report text |
| "Chai aur OS/DBMS playlists": none found on the channel's playlist page or by search | [V] channel listing; Neso used instead |
| Kept as right: CampusX ML/DL playlist IDs, PortSwigger, Juice Shop, PG4E, FSDL 2022, HF course, Google MLCC, LFS101, OSTEP, Refactoring Guru, System Design Primer, NeetCode | [V] below |

## 2. CampusX: primary AI/ML provider [C §6] (order of the brief, all [V] owner = CampusX)
| # | Brief item | Playlist | ID | Videos |
|---|---|---|---|---|
| 1 | Python foundations | 100 Days of Python Programming | `PLKnIA16_Rmvb1RYR-iTA_hzckhdONtSW4` | to count at import |
| 1b | (alt.) | Python Programming | `PLKnIA16_RmvbmAwZHz41vRzyadG0w75LG` | to count at import |
| 2–3 | Data analysis, NumPy, Pandas | Numpy · Pandas | `PLKnIA16_Rmvb-ToL3RQ_bwxG4_ND-0-DT` · `PLKnIA16_RmvbR85fgbfVRKOiMokUKVupy` | to count at import |
| 4 | Statistics & probability | Statistics for Machine Learning · Probability Basics · Maths for ML | `PLKnIA16_RmvbVrE0eZO2bCaFln6jaNq-1` · `PLKnIA16_RmvYNbPMB6ofVLRCcTPUAftdY` · `PLKnIA16_RmvbYFaaeLY28cWeqV-3vADST` | to count at import |
| 5–6 | 100 Days of ML, algorithms & evaluation | 100 Days of Machine Learning · ML Metrics · Regularization · XgBoost | `PLKnIA16_Rmvbr7zKYQuBfsVkjoLcJgxHH` (134) · `PLKnIA16_RmvZJGOqRjqhOhTEmQW3vDdbQ` · `PLKnIA16_RmvZuSEZ24Wlm13QpsfLlJBM4` · `PLKnIA16_RmvbXJbBW4zCy4Xbr81GRyaC4` | 134 for 100 Days |
| 7 | ML projects | Machine Learning Case Study | `PLKnIA16_RmvYqcz4vdPmE9HsvMmrr0QO9` | to count |
| 8 | 100 Days of Deep Learning | 100 Days of Deep Learning · Practical DL using PyTorch | `PLKnIA16_RmvYuZauWaPlRTC54KxSNLtNn` (84) · `PLKnIA16_Rmvboy8bmDCjwNHgTaYH2puK7` | 84 |
| 9 | NLP | Natural Language Processing (NLP) | `PLKnIA16_RmvZo7fp5kkIth6nRTeQQsjfX` | to count |
| 10–11 | Transformers, Generative AI | Generative AI using LangChain | `PLKnIA16_RmvaTbihpo4MtzVm4XOQa0ER0` | to count |
| 12 | LangChain | (same playlist) | — | — |
| 13 | LangGraph & agentic AI | Agentic AI using LangGraph | `PLKnIA16_RmvYsvB8qkUQuJmJNuiCUJFPL` | 28 |
| 14 | MCP | Model Context Protocol | `PLKnIA16_Rmva_oZ9F4ayUu9qcWgF7Fyc0` | 8 |
| 15 | AI engineering projects | RAG Playlist · Memory in LLMs · LLM Evaluation · FastAPI for ML · 100 Days of MLOps | `PLKnIA16_Rmva0dRLWEHLznSHKbFD_RJfX` · `PLKnIA16_RmvbtL3dyYE7s-GFna48trwfK` · `PLEneLIDJFpcA` · `PLKnIA16_RmvZ41tjbKB2ZnwchfniNsMuQ` · `PLKnIA16_RmvaKHYjy5v0dJh8edeaEWb-b` | to count |

Notes:
- **Language:** Hindi [R].
- **Free status:** the YouTube playlists are free to watch [V]. CampusX notes and paid programmes are
  **not** assumed free [C].
- **No dedicated Transformers playlist was found** among the channel's first 30 playlists. Transformers
  are covered inside 100 Days of Deep Learning [R]. Confirm at import.
- **Already in Engineer's Atlas:** 100 Days ML/DL, LangGraph, LangChain, MCP, RAG, Maths for ML, MLOps,
  PyTorch, FastAPI for ML [C].
- **Not in Atlas yet:** NLP, 100 Days of Python, NumPy, Pandas, Statistics [C].

## 3. CS Fundamentals [C §5] (all [V])
| Subject | Primary (Hindi) | Primary (English) | Book / reference |
|---|---|---|---|
| Computer Networks | Chai aur Code, *Chai aur Computer Network*, `PLd1s-PEC5Pio` (49 videos) | Neso Academy, *Computer Networks*, `PLBlnK6fEyqRgMCUAG0XRw78UA8qnv6jEx` | — |
| Operating Systems | — (no Chai aur Code playlist found) | Neso Academy, *Operating System*, `PLBlnK6fEyqRiVhbXDGLXDk_OQAeuVcp2O` | OSTEP (free book) https://pages.cs.wisc.edu/~remzi/OSTEP/ |
| DBMS | — | Neso Academy, *Database Management Systems*, `PLBlnK6fEyqRi_CUQ-FXxgzKQ1dwr_ZJWZ` (Atlas also has `PLBlnK6fEyqRiyryTrbKHX1Sh9luYI0dhX`) | PostgreSQL tutorial https://www.postgresql.org/docs/current/tutorial.html |

## 4. Other verified resources by track
Status codes are from 2026-12-02. "→" is the final URL after a redirect.

**Python**
| Resource | URL | Lang | Free | Verified |
|---|---|---|---|---|
| Python official tutorial | https://docs.python.org/3/tutorial/ | EN | yes | 200 |
| asyncio docs · PEP 484 | https://docs.python.org/3/library/asyncio.html · https://peps.python.org/pep-0484/ | EN | yes | 200 |
| Corey Schafer, Python OOP Tutorials | playlist `PL-osiE80TeTsqhIuOqKhwlXsIBIdSeYtc` | EN | yes | owner ✓ |
| Chai aur Code, Chai aur Python | playlist `PLu71SKxNbfoBsMugTFALhdLlZ5VOqCg2s` | HI | yes | owner ✓ |
| Google's Python Class | https://developers.google.com/edu/python | EN | yes [R] | 200 (age of videos: check) |
| MIT 6.0001 (Fall 2016) | https://ocw.mit.edu/courses/6-0001-introduction-to-computer-science-and-programming-in-python-fall-2016/ | EN | yes | 200 |
| CS50's Python (CS50P) | https://cs50.harvard.edu/python/ | EN | yes [R] | 200 |
| Automate the Boring Stuff | https://automatetheboringstuff.com/ | EN | free online [R] | 200 |
| pytest docs | https://docs.pytest.org/en/stable/ | EN | yes | 200 |
| Boot.dev Learn Python | → https://www.boot.dev/courses/learn-python-beginners | EN | **freemium** [R] | 200 |

**Backend**
| Resource | URL | Free | Verified |
|---|---|---|---|
| FastAPI tutorial | https://fastapi.tiangolo.com/tutorial/ | yes | 200 |
| SQLAlchemy 2.0 tutorial | https://docs.sqlalchemy.org/en/20/tutorial/ | yes | 200 |
| Flask Mega-Tutorial (Grinberg) | https://blog.miguelgrinberg.com/post/the-flask-mega-tutorial-part-i-hello-world | yes [R] | 200 |
| Celery · RQ docs | https://docs.celeryq.dev/en/stable/ · https://python-rq.org/ | yes | 200 |
| Redis learning hub | → https://redis.io/dev/ | yes | 200 |

**AI / ML**
| Resource | URL | Free | Verified |
|---|---|---|---|
| Google ML Crash Course | https://developers.google.com/machine-learning/crash-course | yes [R] | 200 |
| scikit-learn Getting Started / User Guide | https://scikit-learn.org/stable/getting_started.html | yes | 200 |
| Kaggle Learn: Python, Pandas, Intro ML, Intermediate ML | https://www.kaggle.com/learn/python (etc.) | yes, sign-in [R] | 200 |
| NumPy beginners · pandas getting started | https://numpy.org/doc/stable/user/absolute_beginners.html · https://pandas.pydata.org/docs/getting_started/index.html | yes | 200 |
| 3Blue1Brown, Essence of linear algebra / calculus | `PLZHQObOWTQDPD3MizzM2xVFitgF8hE_ab` · `PLZHQObOWTQDMsr9K-rj53DwVRMYO3t5Yr` | yes | owner ✓ |
| Khan Academy statistics & probability | https://www.khanacademy.org/math/statistics-probability | yes | 200 |
| fast.ai course | https://course.fast.ai/ | yes | 200 |
| Hugging Face Learn / LLM course | https://huggingface.co/learn · https://huggingface.co/learn/llm-course/chapter1/1 | yes [R] | 200 |
| LangChain docs · LangChain Academy | https://docs.langchain.com/ · https://academy.langchain.com/ | docs yes; Academy free [R] | 200 |
| DeepLearning.AI courses | → https://www.deeplearning.ai/courses | **per course; check each** | 200 |
| OpenAI Cookbook | https://github.com/openai/openai-cookbook | yes | repo ✓ |
| HF Evaluate docs | https://huggingface.co/docs/evaluate/index | yes | 200 |
| Full Stack Deep Learning 2022 | https://fullstackdeeplearning.com/course/2022/ | yes [R] | 200 |

**Security**
| Resource | URL | Free | Verified |
|---|---|---|---|
| PortSwigger Web Security Academy · LLM attacks | https://portswigger.net/web-security · https://portswigger.net/web-security/llm-attacks | yes, account [R] | 200 |
| OWASP Juice Shop | → https://owasp.org/projects/juice-shop · repo `juice-shop/juice-shop` | yes | 200, repo ✓ |
| OWASP Top 10 · Cheat Sheets · LLM Top 10 | → https://owasp.org/projects/top-ten · https://cheatsheetseries.owasp.org/ · https://genai.owasp.org/llm-top-10/ | yes | 200 |
| Snyk Learn: prompt injection | https://learn.snyk.io/lesson/prompt-injection/ | yes [R] | 200 |
| OverTheWire Bandit | https://overthewire.org/wargames/bandit/ | yes | 200 |
| OWASP ZAP | https://www.zaproxy.org/ | yes | 200 |

**DevOps and tools**
| Resource | URL | Free | Verified |
|---|---|---|---|
| MIT Missing Semester | https://missing.csail.mit.edu/ | yes | 200 |
| LFS101x Introduction to Linux | https://training.linuxfoundation.org/training/introduction-to-linux/ | yes [R] | 200 |
| The Linux Command Line (book) | https://linuxcommand.org/tlcl.php | yes | 200 |
| Pro Git · GitHub Skills | https://git-scm.com/book/en/v2 · https://skills.github.com/ | yes | 200 |
| Docker docs (Get started) | → https://docs.docker.com/learn/ | yes | 200 |
| Play with Docker | https://labs.play-with-docker.com/ | yes, account [R] | 200 |
| GitHub Actions docs | https://docs.github.com/en/actions | yes | 200 |
| Kubernetes basics | https://kubernetes.io/docs/tutorials/kubernetes-basics/ | yes | 200 |
| Prometheus overview | https://prometheus.io/docs/introduction/overview/ | yes | 200 |
| Chai aur Code, Chai aur DevOps | `PLH3yeO5oHHuU` | yes | owner ✓ |
| roadmap.sh | https://roadmap.sh/ | yes | 200 |

**Databases**
| Resource | URL | Free | Verified |
|---|---|---|---|
| PostgreSQL for Everybody | https://www.pg4e.com/ | yes [R] | 200 |
| PostgreSQL tutorial | https://www.postgresql.org/docs/current/tutorial.html | yes | 200 |
| SQLZoo | → https://sqlzoo.net/wiki/SQL_Tutorial | yes | 200 |
| CampusX SQL for Data Science | `PLKnIA16_RmvYun1_5r9Fb4eQigioPB7yn` | yes | owner ✓ |

**DSA, LLD, system design**
| Resource | URL | Free | Verified |
|---|---|---|---|
| NeetCode roadmap | https://neetcode.io/roadmap | yes (core) [R] | 200 |
| takeUforward | https://takeuforward.org/ | yes [R] | 200 |
| VisuAlgo | → https://visualgo.net/en | yes | 200 |
| Exercism Python track | https://exercism.org/tracks/python | yes | 200 |
| Chai aur DSA in Hindi | `PLu71SKxNbfoAMcPw8uJXxjeLwYQV8MkpQ` | yes | owner ✓ |
| Refactoring Guru, patterns in Python | https://refactoring.guru/design-patterns/python | catalogue free [R] | 200 |
| Gaurav Sen, Low Level Design · System Design | `PLMCXHnjXnTnvQVh7WsgZ8SurU1O2v_UM7` · `PLMCXHnjXnTnvo6alSjVkgxV-VH6EPyvoX` | yes | owner ✓ |
| System Design Primer | https://github.com/donnemartin/system-design-primer | yes | repo ✓ |
| Chai aur system design | `PLu71SKxNbfoAUp_BWxZMAft2n81WDMIID` | yes | owner ✓ |
| High Scalability | https://highscalability.com/ | yes | 200 |

Excluded by rule: *Chai aur LLD in Java*, *Chai aur Springboot*, *Chai aur Java*, *Chai aur Typescript*,
and other non-Python language tracks [C].

## 5. Import tiers [Rec]
- **Tier 1 (M3):** every [V] row above that is used by the 4 MVP paths and CS Fundamentals.
- **Tier 2 (M3+):** the rest, after a person confirms free status on the page.
- **Never:** paid courses, unverifiable items, downloaded videos or copied course text.

## 6. Maintenance [Rec]
1. A weekly CI job re-checks every URL and playlist ID: 404s, private videos, playlist length changes.
2. A quarterly manual "free status" review.
3. Store playlist IDs and video IDs, never only a title.
4. Every resource has `last_verified_at`; resources unverified for more than 90 days show a warning badge.
