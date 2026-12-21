#!/usr/bin/env python3
"""
Lightweight, zero-dependency static site generator for Heqing's Blog (blog.heqing.me).
Renders Markdown posts (docs/posts/*.md) and custom interactive HTML posts
into a unified warm-cream editorial theme in ./site/.
"""

from __future__ import annotations

import html
import math
import re
import shutil
from dataclasses import dataclass, field
from pathlib import Path
from typing import List, Optional, Tuple


ROOT = Path(__file__).resolve().parent
DOCS_DIR = ROOT / "docs"
POSTS_DIR = DOCS_DIR / "posts"
PAGES_DIR = DOCS_DIR / "pages"
FILES_DIR = POSTS_DIR / "files"
THEME_DIR = ROOT / "theme"
SITE_DIR = ROOT / "site"

GISCUS_HTML = """
<section class="comments-wrap" id="comments">
  <h2 class="comments-title">💬 评论与讨论</h2>
  <script src="https://giscus.app/client.js"
    data-repo="heqingy/heqingy.github.io"
    data-repo-id="R_kgDONI7SNQ"
    data-category="General"
    data-category-id="DIC_kwDONI7SNc4Cj8Ck"
    data-mapping="pathname"
    data-strict="0"
    data-reactions-enabled="1"
    data-emit-metadata="0"
    data-input-position="top"
    data-theme="light"
    data-lang="zh-CN"
    data-loading="lazy"
    crossorigin="anonymous"
    async>
  </script>
</section>
""".strip()


CF_ANALYTICS_HTML = """<!-- Cloudflare Web Analytics --><script type='module' src='https://static.cloudflareinsights.com/beacon.min.js' data-cf-beacon='{"token": "0bd43f96aac44cdbbb70213fb23a3337"}'></script><!-- End Cloudflare Web Analytics -->"""


def inject_analytics(page_html: str) -> str:
    if "static.cloudflareinsights.com/beacon.min.js" in page_html:
        return page_html
    if "</body>" in page_html:
        return page_html.replace("</body>", f"  {CF_ANALYTICS_HTML}\n</body>", 1)
    return page_html + "\n" + CF_ANALYTICS_HTML


@dataclass
class Post:
    slug: str
    title: str
    date: str
    categories: List[str] = field(default_factory=list)
    comments: bool = True
    draft: bool = False
    featured: bool = False
    threejs: bool = False
    custom_html: Optional[str] = None
    summary: str = ""
    cover: Optional[str] = None
    body_md: str = ""
    word_count: int = 0
    read_minutes: int = 1


# ---------------------------------------------------------------------------
# Frontmatter Parser (Zero-dependency YAML subset matching our posts)
# ---------------------------------------------------------------------------
def parse_frontmatter(raw: str) -> Tuple[dict, str]:
    text = raw.lstrip("\ufeff")
    if not text.startswith("---"):
        return {}, text
    m = re.match(r"^---\s*\n(.*?)\n---\s*\n?(.*)$", text, re.S)
    if not m:
        return {}, text

    fm_lines = m.group(1).splitlines()
    body = m.group(2)
    meta: dict = {}
    current_key: Optional[str] = None
    for line in fm_lines:
        if not line.strip() or line.strip().startswith("#"):
            continue
        # Nested list item:  - Life
        list_m = re.match(r"^\s+-\s+(.*)$", line)
        if list_m and current_key:
            val = list_m.group(1).strip().strip('"').strip("'")
            if not isinstance(meta.get(current_key), list):
                meta[current_key] = []
            meta[current_key].append(val)
            continue
        # Nested key-value:  created: 2024-11-01
        sub_m = re.match(r"^\s+([A-Za-z0-9_]+)\s*:\s*(.*)$", line)
        if sub_m and current_key:
            if not isinstance(meta.get(current_key), dict):
                meta[current_key] = {}
            meta[current_key][sub_m.group(1)] = sub_m.group(2).strip().strip('"').strip("'")
            continue
        # Top-level key: value
        top_m = re.match(r"^([A-Za-z0-9_]+)\s*:\s*(.*)$", line)
        if top_m:
            k = top_m.group(1)
            v = top_m.group(2).strip()
            current_key = k
            if v == "":
                meta[k] = None
            elif v.lower() == "true":
                meta[k] = True
            elif v.lower() == "false":
                meta[k] = False
            elif v.startswith("[") and v.endswith("]"):
                meta[k] = [x.strip().strip('"').strip("'") for x in v[1:-1].split(",") if x.strip()]
            else:
                meta[k] = v.strip('"').strip("'")
    return meta, body


# ---------------------------------------------------------------------------
# Clean Markdown-to-HTML Renderer (Zero-dependency, handles nested lists & quotes)
# ---------------------------------------------------------------------------
def render_inline(text: str) -> str:
    # Extract inline code spans first so inner chars aren't parsed
    code_tokens: List[str] = []

    def stash_code(m: re.Match) -> str:
        idx = len(code_tokens)
        code_tokens.append(f"<code>{html.escape(m.group(1))}</code>")
        return f"\x00CODE{idx}\x00"

    text = re.sub(r"`([^`]+)`", stash_code, text)

    # Escape raw HTML characters
    text = html.escape(text, quote=False)

    # Inline images (if embedded mid-line)
    def repl_img(m: re.Match) -> str:
        alt = m.group(1).strip()
        src = normalize_asset_src(m.group(2).strip())
        return f'<img src="{src}" alt="{html.escape(alt)}" style="max-width:100%; border-radius:8px;" />'

    text = re.sub(r"!\[([^\]]*)\]\(([^)]+)\)", repl_img, text)

    # Links [label](url)
    def repl_link(m: re.Match) -> str:
        label = m.group(1)
        url = m.group(2).strip()
        ext = ' target="_blank" rel="noopener noreferrer"' if url.startswith("http") else ""
        return f'<a href="{html.escape(url)}"{ext}>{label}</a>'

    text = re.sub(r"\[([^\]]+)\]\(([^)]+)\)", repl_link, text)

    # Bold **text**
    text = re.sub(r"\*\*([^*]+)\*\*", r"<strong>\1</strong>", text)
    # Italic *text*
    text = re.sub(r"(?<!\*)\*([^*]+)\*(?!\*)", r"<em>\1</em>", text)

    # Restore code tokens
    for idx, tok in enumerate(code_tokens):
        text = text.replace(f"\x00CODE{idx}\x00", tok)
    return text


def normalize_asset_src(src: str) -> str:
    if src.startswith(("http://", "https://", "/", "../")):
        return src
    if src.startswith("./files/"):
        return "../files/" + src[len("./files/"):]
    if src.startswith("files/"):
        return "../files/" + src[len("files/"):]
    return src


def is_list_line(line: str) -> Optional[Tuple[int, str, str]]:
    """Returns (indent, 'ul'|'ol', content) if line is a list item."""
    m_ul = re.match(r"^(\s*)[-*+]\s+(.*)$", line)
    if m_ul:
        return len(m_ul.group(1)), "ul", m_ul.group(2)
    m_ol = re.match(r"^(\s*)\d+\.\s+(.*)$", line)
    if m_ol:
        return len(m_ol.group(1)), "ol", m_ol.group(2)
    return None


def parse_list(lines: List[str], start: int) -> Tuple[str, int]:
    """Parses nested ordered/unordered lists cleanly."""
    first = is_list_line(lines[start])
    assert first is not None
    base_indent, list_type, _ = first
    out = [f"<{list_type}>"]
    i = start
    n = len(lines)

    while i < n:
        if not lines[i].strip():
            # Blank line: peek ahead to see if list continues
            j = i + 1
            while j < n and not lines[j].strip():
                j += 1
            if j < n:
                nxt = is_list_line(lines[j])
                if nxt and nxt[0] >= base_indent and (nxt[0] > base_indent or nxt[1] == list_type):
                    i = j
                    continue
            break

        info = is_list_line(lines[i])
        if not info:
            break
        indent, ltype, content = info

        if indent < base_indent:
            break
        if indent == base_indent and ltype != list_type:
            break
        if indent > base_indent:
            # Nested list attached to previous <li>
            sub_html, i = parse_list(lines, i)
            if out[-1].endswith("</li>"):
                out[-1] = out[-1][:-5] + "\n" + sub_html + "</li>"
            else:
                out.append(sub_html)
            continue

        # Same-level list item
        item_lines = [content]
        i += 1
        # Collect continuation lines (indented non-list text)
        while i < n and lines[i].strip() and not is_list_line(lines[i]) and re.match(r"^\s{2,}", lines[i]):
            item_lines.append(lines[i].strip())
            i += 1
        item_html = render_inline(" ".join(item_lines))
        # Check for immediately following nested sub-list
        if i < n:
            nxt = is_list_line(lines[i])
            if nxt and nxt[0] > base_indent:
                sub_html, i = parse_list(lines, i)
                out.append(f"<li>{item_html}\n{sub_html}</li>")
                continue
        out.append(f"<li>{item_html}</li>")

    out.append(f"</{list_type}>")
    return "\n".join(out), i


def render_markdown(md_text: str, strip_first_h1: bool = True) -> Tuple[str, List[Tuple[str, str]]]:
    """
    Renders Markdown into HTML and returns (html_content, [(heading_id, heading_title), ...]).
    """
    # Strip HTML comments (e.g. <!-- ... -->)
    md_text = re.sub(r"<!--.*?-->", "", md_text, flags=re.S)
    lines = md_text.splitlines()
    n = len(lines)
    i = 0
    out: List[str] = []
    toc: List[Tuple[str, str]] = []
    h2_counter = 0
    stripped_h1 = False

    while i < n:
        line = lines[i]
        stripped = line.strip()

        if not stripped:
            i += 1
            continue

        # Fenced code block ```
        fence_m = re.match(r"^```(\w*)\s*$", stripped)
        if fence_m:
            lang = fence_m.group(1)
            code_lines = []
            i += 1
            while i < n and not lines[i].strip().startswith("```"):
                code_lines.append(lines[i])
                i += 1
            if i < n:
                i += 1
            cls = f' class="language-{html.escape(lang)}"' if lang else ""
            out.append(f"<pre><code{cls}>{html.escape(chr(10).join(code_lines))}</code></pre>")
            continue

        # Horizontal rule
        if re.match(r"^([-*_])\1{2,}\s*$", stripped):
            out.append("<hr />")
            i += 1
            continue

        # Headings # / ## / ###
        h_m = re.match(r"^(#{1,4})\s+(.*)$", stripped)
        if h_m:
            level = len(h_m.group(1))
            htitle = h_m.group(2).strip()
            i += 1
            if level == 1 and strip_first_h1 and not stripped_h1:
                stripped_h1 = True
                continue
            if level == 2:
                h2_counter += 1
                hid = f"sec-{h2_counter}"
                toc.append((hid, htitle))
                num_str = f"{h2_counter:02d}"
                out.append(f'<h2 id="{hid}"><span class="chapter-num">{num_str}</span>{render_inline(htitle)}</h2>')
            else:
                out.append(f"<h{level}>{render_inline(htitle)}</h{level}>")
            continue

        # Standalone interactive embed directive {{embed:files/xxx.html}}
        emb_m = re.match(r"^\{\{embed:([^}]+)\}\}\s*$", stripped)
        if emb_m:
            emb_path = POSTS_DIR / emb_m.group(1).strip()
            if emb_path.exists():
                out.append(emb_path.read_text(encoding="utf-8"))
            i += 1
            continue

        # Standalone image paragraph ![alt](src)
        img_m = re.match(r"^!\[([^\]]*)\]\(([^)]+)\)\s*$", stripped)
        if img_m:
            alt = img_m.group(1).strip()
            src = normalize_asset_src(img_m.group(2).strip())
            caption_html = ""
            if alt and alt.lower() not in {"alt text", "image", "img"}:
                caption_html = f"<figcaption>{html.escape(alt)}</figcaption>"
            out.append(
                f'<figure class="article-figure">'
                f'<img src="{html.escape(src)}" alt="{html.escape(alt)}" loading="lazy" />'
                f"{caption_html}</figure>"
            )
            i += 1
            continue

        # Blockquote > ... (supports lazy continuation lines like 00008's appendix!)
        if stripped.startswith(">"):
            bq_lines: List[str] = []
            while i < n:
                cur = lines[i]
                cs = cur.strip()
                if cs.startswith(">"):
                    bq_lines.append(re.sub(r"^\s*>\s?", "", cur, count=1))
                    i += 1
                elif bq_lines and cs and (
                    re.match(r"^\s+[-*+]\s+", cur)
                    or re.match(r"^（\d+）", cs)
                    or re.match(r"^问：", cs)
                ):
                    # Lazy continuation inside blockquote (matches 00008 formatting)
                    bq_lines.append(cur)
                    i += 1
                else:
                    break
            inner_html, _ = render_markdown("\n".join(bq_lines), strip_first_h1=False)
            out.append(f"<blockquote>\n{inner_html}\n</blockquote>")
            continue

        # Lists
        if is_list_line(line):
            list_html, i = parse_list(lines, i)
            out.append(list_html)
            continue

        # Regular paragraph (merge consecutive plain lines, stop on block tokens)
        para_lines = [stripped]
        i += 1
        while i < n:
            nxt = lines[i]
            ns = nxt.strip()
            if (
                not ns
                or ns.startswith(("#", ">", "```", "{{embed:"))
                or re.match(r"^!\[([^\]]*)\]\(([^)]+)\)\s*$", ns)
                or is_list_line(nxt)
                or re.match(r"^([-*_])\1{2,}\s*$", ns)
            ):
                break
            para_lines.append(ns)
            i += 1
        out.append(f"<p>{'<br />'.join(render_inline(p) for p in para_lines)}</p>")

    return "\n".join(out), toc


# ---------------------------------------------------------------------------
# Metadata & Excerpt Extraction
# ---------------------------------------------------------------------------
def extract_title_and_excerpt(body_md: str) -> Tuple[str, str, Optional[str], int]:
    cleaned = re.sub(r"<!--.*?-->", "", body_md, flags=re.S)
    title = "Untitled"
    m_h1 = re.search(r"^#\s+(.*)$", cleaned, re.M)
    if m_h1:
        title = m_h1.group(1).strip()

    # Find first image for optional card thumbnail
    cover = None
    m_img = re.search(r"!\[[^\]]*\]\(([^)]+)\)", cleaned)
    if m_img:
        src = m_img.group(1).strip()
        if src.startswith("./files/"):
            cover = "posts/files/" + src[len("./files/"):]
        elif src.startswith("files/"):
            cover = "posts/files/" + src[len("files/"):]

    # Plain-text excerpt from first non-heading, non-image paragraph
    excerpt = ""
    for para in re.split(r"\n\s*\n", cleaned):
        p = para.strip()
        if not p or p.startswith(("#", "![", "```", "---", "{{embed:")):
            continue
        p = re.sub(r"^>\s?", "", p, flags=re.M)
        p = re.sub(r"!\[[^\]]*\]\([^)]+\)", "", p)
        p = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", p)
        p = re.sub(r"[*`_]", "", p)
        p = re.sub(r"\s+", " ", p).strip()
        if len(p) >= 24:
            excerpt = p[:138] + ("…" if len(p) > 138 else "")
            break

    # Approximate CJK + word count
    plain = re.sub(r"[#*`>\[\]()!_-]", "", cleaned)
    cjk = len(re.findall(r"[\u4e00-\u9fff]", plain))
    en_words = len(re.findall(r"[A-Za-z0-9]+", plain))
    words = cjk + en_words
    return title, excerpt, cover, words


# ---------------------------------------------------------------------------
# Page Builders
# ---------------------------------------------------------------------------
def build_prev_next_html(posts: List[Post], idx: int) -> str:
    # posts are sorted newest first: idx+1 is older (prev), idx-1 is newer (next)
    older = posts[idx + 1] if idx + 1 < len(posts) else None
    newer = posts[idx - 1] if idx - 1 >= 0 else None

    left_card = (
        f'<a class="post-nav-card prev" href="../{older.slug}/">'
        f'<span class="post-nav-label">← 上一篇 · {older.date}</span>'
        f'<span class="post-nav-title">{html.escape(older.title)}</span>'
        f"</a>"
        if older
        else "<div></div>"
    )
    right_card = (
        f'<a class="post-nav-card next" href="../{newer.slug}/">'
        f'<span class="post-nav-label">下一篇 · {newer.date} →</span>'
        f'<span class="post-nav-title">{html.escape(newer.title)}</span>'
        f"</a>"
        if newer
        else "<div></div>"
    )
    return f'<nav class="post-nav-wrap" aria-label="文章导航">\n  {left_card}\n  {right_card}\n</nav>'


def render_markdown_post_page(post: Post, posts: List[Post], idx: int) -> str:
    body_html, toc = render_markdown(post.body_md, strip_first_h1=True)

    # Topbar quick-jump links (up to 5 sections)
    toc_links = ['<a href="../../">← 全部文章</a>']
    for hid, htitle in toc[:4]:
        short = htitle if len(htitle) <= 9 else htitle[:8] + "…"
        toc_links.append(f'<a href="#{hid}">{html.escape(short)}</a>')

    tags_html = "".join(f'<span class="tag-chip">{html.escape(c)}</span>' for c in post.categories)
    nav_html = build_prev_next_html(posts, idx)
    comments_html = GISCUS_HTML if post.comments else ""
    three_head = (
        '  <script src="https://cdn.jsdelivr.net/npm/three@0.147.0/build/three.min.js"></script>\n'
        '  <script>if (typeof THREE === "undefined") { document.write(\'<script src="https://unpkg.com/three@0.147.0/build/three.min.js"><\\/script>\'); }</script>\n'
        if post.threejs
        else ""
    )

    return f"""<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>{html.escape(post.title)} · Heqing's Blog</title>
  <meta name="description" content="{html.escape(post.summary)}" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&family=Noto+Serif+SC:wght@500;700;900&display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="../../assets/style.css" />
{three_head}</head>
<body>
  <div class="progress-bar" id="progressBar"></div>

  <header class="topbar">
    <div class="topbar-inner">
      <a href="../../" class="brand"><span class="brand-dot"></span>Heqing's Blog</a>
      <nav class="nav-links">
        {"".join(toc_links)}
      </nav>
    </div>
  </header>

  <main>
    <header class="article-hero">
      <div class="article-hero-tags">{tags_html}</div>
      <h1>{html.escape(post.title)}</h1>
      <div class="article-hero-meta">
        <span>📅 {post.date}</span>
        <span>✍️ 约 {post.word_count:,} 字</span>
        <span>⏱️ 阅读约 {post.read_minutes} 分钟</span>
      </div>
    </header>

    <article class="article-body">
      {body_html}
    </article>

    {nav_html}
    {comments_html}
  </main>

  <footer class="site-footer">
    <span>© Heqing's Blog · <a href="../../">返回首页</a></span>
    <span><a href="https://github.com/heqingy" target="_blank" rel="noopener noreferrer">GitHub</a> · <a href="https://www.linkedin.com/in/heqing-ya/" target="_blank" rel="noopener noreferrer">LinkedIn</a></span>
  </footer>

  <script>
    const bar = document.getElementById('progressBar');
    window.addEventListener('scroll', () => {{
      const h = document.documentElement.scrollHeight - window.innerHeight;
      bar.style.width = (h > 0 ? Math.min(100, Math.max(0, (window.scrollY / h) * 100)) : 0) + '%';
    }}, {{ passive: true }});
  </script>
</body>
</html>
"""


def render_custom_html_post_page(post: Post, posts: List[Post], idx: int) -> str:
    src_path = POSTS_DIR / post.custom_html
    raw = src_path.read_text(encoding="utf-8")

    # 1. Fix relative asset paths (00012_* -> ../files/00012_*)
    raw = raw.replace('src="00012_haidilao_puzzle.jpg"', 'src="../files/00012_haidilao_puzzle.jpg"')
    raw = raw.replace('src="00012_rubik_layer.js"', 'src="../files/00012_rubik_layer.js"')

    # 2. Point topbar brand back to blog homepage (../../)
    raw = raw.replace(
        '<a href="#top" class="brand"><span class="brand-dot"></span>Heqing\'s Blog · 交互专栏</a>',
        '<a href="../../" class="brand"><span class="brand-dot"></span>← Heqing\'s Blog</a>'
    )

    # 3. Inject Prev/Next + Giscus styles & markup cleanly before <footer>
    extra_css = """
    .post-nav-wrap {
      max-width: 740px;
      margin: 28px auto 0;
      padding: 24px 24px 0;
      border-top: 1px solid var(--border);
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 14px;
    }
    .post-nav-card {
      display: flex;
      flex-direction: column;
      gap: 5px;
      padding: 15px 18px;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      text-decoration: none;
      color: inherit;
      transition: all 0.18s;
    }
    .post-nav-card:hover {
      border-color: var(--accent);
      background: var(--surface-soft);
      transform: translateY(-2px);
    }
    .post-nav-card.next { text-align: right; }
    .post-nav-label { font-size: 12px; color: var(--ink-light); font-family: var(--font-mono); }
    .post-nav-title { font-family: var(--font-serif); font-size: 15px; font-weight: 700; color: var(--ink); line-height: 1.45; }
    .comments-wrap { max-width: 740px; margin: 32px auto 0; padding: 24px 24px 0; border-top: 1px solid var(--border); }
    .comments-title { font-family: var(--font-serif); font-size: 19px; font-weight: 700; margin: 0 0 18px; color: var(--ink); }
    @media (max-width: 640px) { .post-nav-wrap { grid-template-columns: 1fr; } .post-nav-card.next { text-align: left; } }
    """
    raw = raw.replace("</style>", extra_css + "\n  </style>", 1)

    nav_html = build_prev_next_html(posts, idx)
    comments_html = GISCUS_HTML if post.comments else ""
    raw = raw.replace("  </main>", f"\n    {nav_html}\n    {comments_html}\n  </main>", 1)
    return raw


def render_homepage(posts: List[Post]) -> str:
    # Collect categories in stable popularity order
    cat_counts: dict[str, int] = {}
    for p in posts:
        for c in p.categories:
            cat_counts[c] = cat_counts.get(c, 0) + 1
    cats_sorted = sorted(cat_counts.keys(), key=lambda c: (-cat_counts[c], c))

    cat_buttons = [f'<button class="cat-pill active" data-cat="ALL">全部 ({len(posts)})</button>']
    for c in cats_sorted:
        cat_buttons.append(f'<button class="cat-pill" data-cat="{html.escape(c)}">{html.escape(c)} ({cat_counts[c]})</button>')

    featured = next((p for p in posts if p.featured), None)
    regular_posts = [p for p in posts if p is not featured]

    featured_html = ""
    if featured:
        f_cats = " ".join(featured.categories)
        f_tags = "".join(f'<span class="tag-chip">{html.escape(c)}</span>' for c in featured.categories)
        thumb_html = (
            f'<div class="featured-thumb"><img src="{html.escape(featured.cover)}" alt="{html.escape(featured.title)}" /></div>'
            if featured.cover
            else ""
        )
        featured_html = f"""
    <a class="featured-card filterable" href="posts/{featured.slug}/"
       data-cats="{html.escape(f_cats)}"
       data-search="{html.escape((featured.title + ' ' + featured.summary + ' ' + f_cats).lower())}">
      <div>
        <div class="featured-badge">✨ 最新 · 3D 交互专栏</div>
        <h2>{html.escape(featured.title)}</h2>
        <p class="featured-excerpt">{html.escape(featured.summary)}</p>
        <div class="post-meta-row">
          <span>{featured.date}</span>
          <span>·</span>
          <span>约 {featured.read_minutes} 分钟</span>
          {f_tags}
        </div>
        <span class="read-more-cta">进入 3D 交互阅读 →</span>
      </div>
      {thumb_html}
    </a>"""

    cards_html = []
    for p in regular_posts:
        p_cats = " ".join(p.categories)
        tags = "".join(f'<span class="tag-chip">{html.escape(c)}</span>' for c in p.categories)
        if p.custom_html or p.threejs:
            tags = '<span class="tag-chip interactive">3D 交互</span>' + tags
        thumb = (
            f'<div class="post-card-thumb"><img src="{html.escape(p.cover)}" alt="{html.escape(p.title)}" loading="lazy" /></div>'
            if p.cover
            else ""
        )
        cards_html.append(f"""
      <a class="post-card filterable" href="posts/{p.slug}/"
         data-cats="{html.escape(p_cats)}"
         data-search="{html.escape((p.title + ' ' + p.summary + ' ' + p_cats).lower())}">
        <div class="post-card-main">
          <div class="post-meta-row">
            <span>{p.date}</span>
            <span>·</span>
            <span>约 {p.read_minutes} 分钟</span>
            {tags}
          </div>
          <h3>{html.escape(p.title)}</h3>
          <p class="post-excerpt">{html.escape(p.summary)}</p>
        </div>
        {thumb}
      </a>""")

    return f"""<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Heqing's Blog · 思考、技术与生活</title>
  <meta name="description" content="Heqing 的中文博客：关于思考、逻辑、工程、家庭与普世智慧。" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&family=Noto+Serif+SC:wght@500;700;900&display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="assets/style.css" />
</head>
<body>
  <header class="topbar">
    <div class="topbar-inner">
      <a href="./" class="brand"><span class="brand-dot"></span>Heqing's Blog</a>
      <nav class="nav-links">
        <a href="./" class="active">全部文章</a>
        <a href="rubik-beginner/">魔方教程</a>
        <a href="https://github.com/heqingy" target="_blank" rel="noopener noreferrer">GitHub ↗</a>
        <a href="https://www.linkedin.com/in/heqing-ya/" target="_blank" rel="noopener noreferrer">LinkedIn ↗</a>
      </nav>
    </div>
  </header>

  <section class="home-hero">
    <div class="hero-kicker">Heqing's Blog · 中文专栏 · 共 {len(posts)} 篇</div>
    <h1>思考、技术与生活</h1>
    <div class="home-quote">
      “如果你只思考而不写下来，那你只是以为你在思考。”
      <span>—— Paul Graham / Leslie Lamport</span>
    </div>
  </section>

  <main class="home-container">
    <div class="filter-bar">
      <div class="cat-pills" id="catPills">
        {"".join(cat_buttons)}
      </div>
      <input type="search" class="search-input" id="searchInput" placeholder="搜索文章标题或关键词…" aria-label="搜索文章" />
    </div>

    {featured_html}

    <div class="posts-grid" id="postsGrid">
      {"".join(cards_html)}
    </div>

    <div class="empty-state" id="emptyState">
      没有找到匹配的文章，试试切换分类或清空搜索词。
    </div>
  </main>

  <footer class="site-footer">
    <span>© Heqing's Blog · blog.heqing.me</span>
    <span><a href="https://github.com/heqingy" target="_blank" rel="noopener noreferrer">GitHub</a> · <a href="https://www.linkedin.com/in/heqing-ya/" target="_blank" rel="noopener noreferrer">LinkedIn</a></span>
  </footer>

  <script>
    (() => {{
      let activeCat = 'ALL';
      const pills = document.querySelectorAll('#catPills .cat-pill');
      const items = document.querySelectorAll('.filterable');
      const searchInput = document.getElementById('searchInput');
      const emptyState = document.getElementById('emptyState');

      function applyFilter() {{
        const q = searchInput.value.trim().toLowerCase();
        let visibleCount = 0;
        items.forEach(el => {{
          const cats = (el.dataset.cats || '').split(' ');
          const text = el.dataset.search || '';
          const matchCat = activeCat === 'ALL' || cats.includes(activeCat);
          const matchQuery = !q || text.includes(q);
          const show = matchCat && matchQuery;
          el.style.display = show ? '' : 'none';
          if (show) visibleCount++;
        }});
        emptyState.style.display = visibleCount === 0 ? 'block' : 'none';
      }}

      pills.forEach(btn => {{
        btn.addEventListener('click', () => {{
          activeCat = btn.dataset.cat;
          pills.forEach(b => b.classList.toggle('active', b === btn));
          applyFilter();
        }});
      }});
      searchInput.addEventListener('input', applyFilter);
    }})();
  </script>
</body>
</html>
"""


# ---------------------------------------------------------------------------
# Main Build Pipeline
# ---------------------------------------------------------------------------
def load_posts() -> List[Post]:
    posts: List[Post] = []
    for md_path in sorted(POSTS_DIR.glob("*.md")):
        raw = md_path.read_text(encoding="utf-8")
        if not raw.strip():
            continue
        meta, body = parse_frontmatter(raw)
        if meta.get("draft") is True:
            continue

        date_obj = meta.get("date")
        if isinstance(date_obj, dict):
            date_str = str(date_obj.get("created", "2024-01-01"))
        elif isinstance(date_obj, str):
            date_str = date_obj
        else:
            date_str = "2024-01-01"

        cats = meta.get("categories") or []
        if isinstance(cats, str):
            cats = [cats]

        title, auto_excerpt, auto_cover, words = extract_title_and_excerpt(body)
        if meta.get("title"):
            title = str(meta["title"])
        summary = str(meta.get("summary") or auto_excerpt)
        cover = str(meta["cover"]) if meta.get("cover") else auto_cover

        custom_html = meta.get("custom_html")
        if custom_html and words < 100:
            words = 1400  # Interactive essay reading estimate

        posts.append(
            Post(
                slug=md_path.stem,
                title=title,
                date=date_str,
                categories=cats,
                comments=bool(meta.get("comments", True)),
                draft=False,
                featured=bool(meta.get("featured", False)),
                threejs=bool(meta.get("threejs", False)),
                custom_html=str(custom_html) if custom_html else None,
                summary=summary,
                cover=cover,
                body_md=body,
                word_count=words,
                read_minutes=max(1, math.ceil(words / 420)),
            )
        )

    # Sort newest first (by date desc, then slug desc)
    posts.sort(key=lambda p: (p.date, p.slug), reverse=True)
    return posts


def build() -> None:
    if SITE_DIR.exists():
        shutil.rmtree(SITE_DIR)
    SITE_DIR.mkdir(parents=True, exist_ok=True)
    (SITE_DIR / "assets").mkdir(parents=True, exist_ok=True)
    (SITE_DIR / "posts").mkdir(parents=True, exist_ok=True)

    # Copy theme CSS
    shutil.copy2(THEME_DIR / "style.css", SITE_DIR / "assets" / "style.css")

    # Copy CNAME if present
    cname = DOCS_DIR / "CNAME"
    if cname.exists():
        shutil.copy2(cname, SITE_DIR / "CNAME")

    posts = load_posts()
    custom_html_names = {Path(p.custom_html).name for p in posts if p.custom_html}

    # Copy post assets (images, gifs, scripts, glb, etc., skipping embedded/wechat/custom_html sources)
    if FILES_DIR.exists():
        dst_files = SITE_DIR / "posts" / "files"
        dst_files.mkdir(parents=True, exist_ok=True)
        for item in FILES_DIR.iterdir():
            if (
                item.is_file()
                and not item.name.startswith(".")
                and not item.name.endswith(("_wechat.html", "_3d.html"))
                and item.name not in custom_html_names
            ):
                shutil.copy2(item, dst_files / item.name)

    # Render each post
    for idx, post in enumerate(posts):
        post_dir = SITE_DIR / "posts" / post.slug
        post_dir.mkdir(parents=True, exist_ok=True)
        if post.custom_html:
            page_html = render_custom_html_post_page(post, posts, idx)
        else:
            page_html = render_markdown_post_page(post, posts, idx)
        (post_dir / "index.html").write_text(inject_analytics(page_html), encoding="utf-8")

    # Render standalone pages (docs/pages/*.html -> site/<slug>/index.html)
    built_pages = []
    if PAGES_DIR.exists():
        for page_path in sorted(PAGES_DIR.glob("*.html")):
            slug = page_path.stem
            page_dir = SITE_DIR / slug
            page_dir.mkdir(parents=True, exist_ok=True)
            raw_page = page_path.read_text(encoding="utf-8")
            (page_dir / "index.html").write_text(inject_analytics(raw_page), encoding="utf-8")
            built_pages.append(slug)

    # Render homepage
    (SITE_DIR / "index.html").write_text(inject_analytics(render_homepage(posts)), encoding="utf-8")

    # Also add .nojekyll so GitHub Pages serves cleanly
    (SITE_DIR / ".nojekyll").write_text("", encoding="utf-8")

    print(f"Built {len(posts)} posts and {len(built_pages)} pages into {SITE_DIR}:")
    for p in posts:
        kind = "[3D HTML]" if p.custom_html else "[Markdown]"
        print(f"  - {p.date}  {kind:10s}  {p.slug}  ({p.title})")
    for slug in built_pages:
        print(f"  - [Page]      /{slug}/")


if __name__ == "__main__":
    build()
