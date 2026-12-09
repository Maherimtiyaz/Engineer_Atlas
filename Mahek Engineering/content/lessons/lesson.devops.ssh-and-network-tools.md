---
id: lesson.devops.ssh-and-network-tools
title: SSH keys and network troubleshooting with curl, ss and dig
type: text
track: devops
topics: [Linux]
est_min: 55
objectives:
  - Create an SSH key pair, install the public key on a server account and log in with it, using an `~/.ssh/config` entry.
  - Check which programs are listening on which ports with `ss`, and test an HTTP service with `curl`, reading its status code and exit code.
  - Look up DNS records with `dig` and tell a DNS failure from a refused connection and a timeout.
prerequisites: [lesson.devops.services-and-supervision]
real_world: >
  Most work on a server starts with `ssh`, and most outages start with a question such as "is it running,
  is it listening, can I reach it, does the name resolve?". Engineers answer those questions in a minute
  with ssh, ss, curl and dig, before they look at any application code. Key-based login is also what CI
  systems and deployment tools use to reach servers, so understanding which key lives where is part of
  keeping a system secure.
visual: |
  your laptop                                 the server
  ~/.ssh/lab_key      (private, mode 600)      ~/.ssh/authorized_keys  (holds lab_key.pub)
  ~/.ssh/lab_key.pub  (public, safe to share)  sshd listening on :22
        │   ssh lab  ──────── TCP ───────────────►  proves it holds the private key: logged in
        │
  "Is it up?" checklist, from the outside in
    dig name        does the name resolve to an address?     NXDOMAIN = no such name
    curl URL        does a TCP connection open?              exit 7  = refused (nothing listening)
                    does it answer in time?                  exit 28 = timeout
                    what did it answer?                      HTTP status code
    ss -ltnp        (on the server) which process listens on which port?
visual_alt: >
  The laptop keeps the private key and gives only the public key to the server, which stores it in
  authorized_keys; at login the laptop proves it has the private key. Below, a checklist: dig checks the
  name, curl checks the connection, the time and the HTTP status, and ss on the server shows which process
  listens on which port.
visual_caption: The private key never leaves your machine; troubleshoot from the name, to the connection, to the answer.
references:
  - {resource: missing-semester, role: primary, note: "The lecture on the command-line environment covers SSH, keys and SSH config files."}
  - {resource: yt-chai-computer-network, role: secondary, note: Hindi series; use the DNS and TCP videos to understand what dig and curl are testing.}
  - {resource: lfs101, role: optional, note: "The networking chapter covers addresses, DNS and the basic network tools."}
walkthrough: |
  # Lines starting with $ are typed; the rest is output. Keys, fingerprints, dates and process ids differ
  # on your machine. Here "laptop" and "server" are the same Linux machine: an SSH server (sshd) listens on
  # 127.0.0.1 port 2222 and we log in to our own account. On your own server sshd usually uses port 22.

  # Part 1: SSH keys. -N "" means no passphrase; only for this demo, use a passphrase for real keys.
  $ ssh-keygen -t ed25519 -f ~/.ssh/lab_key -C "lab key" -N "" -q
  $ ls -l ~/.ssh/lab_key ~/.ssh/lab_key.pub
  -rw------- 1 dev dev 399 Dec  9 15:06 /home/dev/.ssh/lab_key
  -rw-r--r-- 1 dev dev  89 Dec  9 15:06 /home/dev/.ssh/lab_key.pub
  $ cut -d' ' -f1,3- ~/.ssh/lab_key.pub
  ssh-ed25519 lab key
  # The server account trusts every public key listed in its ~/.ssh/authorized_keys. Here the server
  # account is our own, so we add it ourselves; for a real server use `ssh-copy-id` or ask its admin.
  $ cat ~/.ssh/lab_key.pub >> ~/.ssh/authorized_keys
  $ chmod 600 ~/.ssh/authorized_keys
  # accept-new trusts the server's host key on the first visit only and refuses if it ever changes.
  $ ssh -i ~/.ssh/lab_key -p 2222 -o StrictHostKeyChecking=accept-new dev@127.0.0.1 'whoami; pwd'
  Warning: Permanently added '[127.0.0.1]:2222' (ED25519) to the list of known hosts.
  dev
  /home/dev
  # A config entry saves typing the address, port, user and key every time:
  # file: ~/.ssh/config
  Host lab
      HostName 127.0.0.1
      Port 2222
      User dev
      IdentityFile ~/.ssh/lab_key

  $ chmod 600 ~/.ssh/config
  $ ssh lab 'echo "hello from $(hostname) as $USER"'
  hello from vm as dev
  $ echo "deploy notes" > notes.txt
  $ scp -q notes.txt lab:/tmp/notes-copy.txt
  $ ssh lab cat /tmp/notes-copy.txt
  deploy notes
  # ssh refuses a private key that other users could read:
  $ chmod 644 ~/.ssh/lab_key
  $ ssh -o BatchMode=yes lab whoami
  @@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@
  @         WARNING: UNPROTECTED PRIVATE KEY FILE!          @
  @@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@
  Permissions 0644 for '/home/dev/.ssh/lab_key' are too open.
  It is required that your private key files are NOT accessible by others.
  This private key will be ignored.
  Load key "/home/dev/.ssh/lab_key": bad permissions
  dev@127.0.0.1: Permission denied (publickey,password).
  $ chmod 600 ~/.ssh/lab_key

  # Part 2: is it listening, and does it answer? Start a small web server in the background:
  $ mkdir -p site && echo "<h1>notes</h1>" > site/index.html
  $ python3 -m http.server 8000 --bind 127.0.0.1 --directory site > http.log 2>&1 &
  $ sleep 1
  $ ss -ltnp 'sport = :8000'
  State  Recv-Q Send-Q Local Address:Port Peer Address:PortProcess
  LISTEN 0      5          127.0.0.1:8000      0.0.0.0:*    users:(("python3",pid=14292,fd=3))
  $ curl -si http://127.0.0.1:8000/
  HTTP/1.0 200 OK
  Server: SimpleHTTP/0.6 Python/3.13.18
  Date: Wed, 09 Dec 2026 15:06:41 GMT
  Content-type: text/html
  Content-Length: 15
  Last-Modified: Wed, 09 Dec 2026 15:06:40 GMT

  <h1>notes</h1>
  $ curl -sS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8000/missing
  404
  # Nothing listens on 8001: the connection is refused at once, curl exits with 7.
  $ curl -sS http://127.0.0.1:8001/
  curl: (7) Failed to connect to 127.0.0.1 port 8001 after 0 ms: Couldn't connect to server
  $ echo $?
  7
  # Something listens on 9000 but never answers: curl gives up after --max-time and exits with 28.
  $ nc -l 127.0.0.1 9000 > /dev/null &
  $ curl -sS --max-time 2 http://127.0.0.1:9000/
  curl: (28) Operation timed out after 2002 milliseconds with 0 bytes received
  $ echo $?
  28

  # Part 3: DNS. dnsmasq is a small DNS server; here it answers for two made-up names on port 5353.
  $ printf '10.0.0.10 api.lab.internal\n10.0.0.20 db.lab.internal\n' > lab.hosts
  $ dnsmasq --no-daemon --port=5353 --listen-address=127.0.0.1 --bind-interfaces --no-resolv \
      --no-hosts --addn-hosts=lab.hosts --local=/lab.internal/ --local-ttl=300 \
      --cname=www.lab.internal,api.lab.internal 2> dns.log &
  $ sleep 1
  $ dig @127.0.0.1 -p 5353 api.lab.internal +noall +answer
  api.lab.internal.	300	IN	A	10.0.0.10
  $ dig @127.0.0.1 -p 5353 www.lab.internal +short
  api.lab.internal.
  10.0.0.10
  $ dig @127.0.0.1 -p 5353 nope.lab.internal | grep status
  ;; ->>HEADER<<- opcode: QUERY, status: NXDOMAIN, id: 32035
  # Stop the web server (job 1) and dnsmasq (job 3); nc (job 2) exited when curl gave up.
  $ kill %1 %3
guided_exercise: >
  If you have a Linux machine or virtual machine, install the tools (on Ubuntu:
  `sudo apt install openssh-server dnsutils dnsmasq-base iproute2 curl`) and work through the walkthrough,
  using port 22 instead of 2222 (or a cloud server you own: then copy the key with
  `ssh-copy-id -i ~/.ssh/lab_key.pub user@server`). Then do three checks of your own. Run `ss -ltn` and
  name the program behind each listening port. Run `ssh -v lab true` and find the lines where the client
  offers your key and the server accepts it. Finally run `dig +short` for a real domain you use, then
  `dig +short` for a misspelled one, and compare the output with what `curl` prints for the same two
  names (`curl: (6) Could not resolve host` is curl's DNS failure, exit code 6).
independent_exercise: >
  Write `check_url.py`, a small Python health checker: given a URL and a timeout, it reports one of
  `ok <status>`, `http-error <status>`, `dns-failure`, `refused` or `timeout`, and exits with 0 only for a
  2xx status. Use `urllib.request.urlopen` with `timeout=` and catch `urllib.error.HTTPError`,
  `urllib.error.URLError` (look at its `.reason`) and `TimeoutError`. Test it against the walkthrough's
  four cases: the running server, `/missing`, port 8001 and the silent `nc` on port 9000, plus a name that
  does not resolve.
quiz:
  - id: q.devlinux.5
    stem: Which file do you give to a server's admin so they can let you log in with your key?
    options: ["`~/.ssh/lab_key`", "`~/.ssh/known_hosts`", "`~/.ssh/config`", "`~/.ssh/lab_key.pub`"]
    answer: 3
    explanation: The `.pub` file is the public half and is safe to share. The private key never leaves your machine.
  - id: q.devlinux.6
    stem: "`curl http://10.0.0.5:8000/health` fails with `curl: (7) Failed to connect ... Couldn't connect to server` straight away. What is the most likely cause?"
    options: ["The domain name does not exist", "The host was reached, but no program is listening on port 8000 (or it listens on another address)", "The server answered 500", "The certificate expired"]
    answer: 1
    explanation: A refused connection is quick. Check with `ss -ltnp` on the server, and remember a program bound to 127.0.0.1 cannot be reached from other machines.
  - id: q.devlinux.7
    stem: "`dig api.example.com` prints `status: NXDOMAIN`. What does that tell you?"
    options: ["The server is down", "The DNS server says the name does not exist, so no connection was even attempted", "Port 53 is closed", "The page returned 404"]
    answer: 1
    explanation: NXDOMAIN is a DNS answer. Fix the name or its DNS record before looking at the server.
  - id: q.devlinux.8
    stem: "`ss -ltn` shows `LISTEN ... 127.0.0.1:5432`. Can another machine connect to this PostgreSQL on port 5432?"
    options: ["Yes, any machine can", "Only over SSH keys", "No; it only listens on the loopback address, so only programs on the same machine can connect", "Only if it uses UDP"]
    answer: 2
    explanation: 127.0.0.1 is the machine itself. A service meant for other machines listens on 0.0.0.0 or a real interface address, ideally behind a firewall.
assignment: >
  Write a one-page troubleshooting runbook for "the API at `https://NAME/health` does not respond", in the
  order you would check things: DNS (`dig`), reachability and timing (`curl -v` with `--max-time`), the
  listener on the server (`ss -ltnp` over `ssh`), the service (`systemctl status`, `journalctl -u`) and the
  disk. For each step give the exact command, what a good result looks like and what each bad result
  means. Include your `check_url.py` as the first automated step.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## SSH keys

An SSH key pair has a private key, which stays on your machine with mode 600, and a public key (`.pub`),
which you copy to every account you want to log in to, into `~/.ssh/authorized_keys`. When you connect, the
server checks that you hold the private key without the key ever crossing the network. Protect the private
key with a passphrase and let `ssh-agent` remember it. On servers, turn off password logins
(`PasswordAuthentication no` in the sshd configuration) once key login works. The first time you connect,
ssh asks you to trust the server's host key and saves it in `~/.ssh/known_hosts`; if that key later changes,
ssh warns loudly, because someone may be in the middle.

## Is it listening, and does it answer?

`ss -ltnp` lists listening TCP sockets (`-l` listening, `-t` TCP, `-n` numbers instead of names, `-p` the
process; you only see other users' process names as root). Older systems have `netstat -ltnp` for the same
job. `curl` tests from the client side: `-i` shows the response headers, `-w '%{http_code}'` prints only the
status, and `--max-time` stops a request that hangs. Its exit code says how it failed: 6 the name did not
resolve, 7 the connection was refused, 28 it timed out. An HTTP error such as 404 or 500 still exits with 0
unless you add `--fail`.

## DNS with dig

`dig NAME` asks a DNS server for a name's records and shows the full answer; `+short` prints only the
values and `@SERVER` picks which DNS server to ask. The `status` line matters: `NOERROR` with an answer
means the name resolves, and `NXDOMAIN` means it does not exist. The number in the answer is the TTL: how
many seconds resolvers may cache the record, which is why a DNS change can take time to reach everyone.
