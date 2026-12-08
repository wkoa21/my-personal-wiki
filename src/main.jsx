import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { createClient } from "@supabase/supabase-js";
import { marked } from "marked";
import DOMPurify from "dompurify";
import "./style.css";

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase = url && key ? createClient(url, key) : null;
const getRoute = () => {
  const p = decodeURIComponent((location.hash || "#/").slice(1));
  if (p.startsWith("/wiki/")) return { page: "wiki", title: p.slice(6) };
  if (p.startsWith("/edit/")) return { page: "edit", title: p.slice(6) };
  if (p.startsWith("/history/")) return { page: "history", title: p.slice(9) };
  return { page: p.slice(1) || "home" };
};
const go = p => { location.hash = p; };
const dateText = s => s ? new Date(s).toLocaleString("ko-KR") : "-";

function toWikiHtml(source) {
  let t = (source || "").replace(/\\r\\n/g, "\\n");
  t = t.replace(/\\[\\[([^\\]|]+)(?:\\|([^\\]]+))?\\]\\]/g,
    (_, target, label) => `[${label || target}](#/wiki/${encodeURIComponent(target.trim())})`);
  t = t.replace(/'''([\\s\\S]+?)'''/g, "**$1**").replace(/''([\\s\\S]+?)''/g, "*$1*");
  t = t.replace(/^(={2,6})\\s*(.*?)\\s*\\1\\s*$/gm,
    (_, marks, title) => `${"#".repeat(marks.length - 1)} ${title}`);
  t = t.replace(/^----+$/gm, "---");
  return DOMPurify.sanitize(marked.parse(t, { breaks: true, gfm: true }));
}

function App() {
  const [session, setSession] = useState(null);
  const [route, setRoute] = useState(getRoute());
  const [docs, setDocs] = useState([]);
  const [current, setCurrent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState("");
  const [authMode, setAuthMode] = useState("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [saving, setSaving] = useState(false);
  const [revisions, setRevisions] = useState([]);
  const [viewRev, setViewRev] = useState(null);

  useEffect(() => {
  if (route.page !== "history" || !current) { setRevisions([]); setViewRev(null); return; }
  let alive = true;
  supabase.from("document_revisions")
    .select("id,title,content,edited_by,created_at")
    .eq("document_id", current.id).order("id", { ascending: false }).limit(100)
    .then(({ data, error }) => {
      if (!alive) return;
      if (error) setNotice(error.message); else setRevisions(data || []);
    });
  return () => { alive = false; };
}, [route.page, current?.id]);

  useEffect(() => {
    const onHash = () => { setRoute(getRoute()); setNotice(""); };
    addEventListener("hashchange", onHash);
    return () => removeEventListener("hashchange", onHash);
  }, []);
  useEffect(() => {
    if (!supabase) { setLoading(false); return; }
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);
  async function loadDocs() {
    if (!supabase) return;
    setLoading(true);
    const { data, error } = await supabase.from("documents")
      .select("id,title,created_by,created_at,updated_at").order("title");
    if (error) setNotice(error.message); else setDocs(data || []);
    setLoading(false);
  }
  useEffect(() => { loadDocs(); }, [session]);
  useEffect(() => {
    if (!supabase || !["wiki", "edit", "history"].includes(route.page)) { setCurrent(null); return; }
    let alive = true;
    supabase.from("documents").select("*").eq("title", route.title).maybeSingle()
      .then(({ data, error }) => {
        if (!alive) return;
        setCurrent(data || null);
        if (error) setNotice(error.message);
        if (route.page === "edit" && data) { setTitle(data.title); setContent(data.content); }
      });
    return () => { alive = false; };
  }, [route.page, route.title]);

  const filtered = useMemo(() => docs.filter(d =>
    d.title.toLowerCase().includes(query.toLowerCase())), [docs, query]);
  const isOwner = !!(session?.user && current?.created_by === session.user.id);

  async function submitAuth(e) {
    e.preventDefault(); setNotice("");
    const r = authMode === "signup"
      ? await supabase.auth.signUp({ email, password })
      : await supabase.auth.signInWithPassword({ email, password });
    if (r.error) setNotice(r.error.message);
    else if (authMode === "signup") setNotice("가입 요청을 처리했습니다. 이메일 확인이 필요한 경우 메일함을 확인하세요.");
    else { setNotice("로그인했습니다."); go("/"); }
  }
  async function signOut() { await supabase.auth.signOut(); go("/"); }

  async function restoreRevision(r) {
  if (!isOwner || !confirm("이 버전으로 되돌립니까?")) return;
  const { error } = await supabase.from("documents")
    .update({ content: r.content })
    .eq("id", current.id).eq("created_by", session.user.id);
  if (error) setNotice(error.message);
  else go(`/wiki/${encodeURIComponent(current.title)}`);
}

  async function saveDocument(e) {
    e.preventDefault();
    if (!session?.user) { go("/login"); return; }
    const cleanTitle = title.trim().replace(/\\s+/g, " ").slice(0, 100);
    if (!cleanTitle) { setNotice("문서 제목을 입력하세요."); return; }
    setSaving(true); setNotice("");
    let result;
    if (route.page === "edit") {
      const original = current;
      if (!original || original.created_by !== session.user.id) {
        setNotice("이 문서를 수정할 권한이 없습니다."); setSaving(false); return;
      }
      result = await supabase.from("documents").update({
        title: cleanTitle, content,
      }).eq("id", original.id).eq("created_by", session.user.id);
    } else {
      result = await supabase.from("documents").insert({
        title: cleanTitle, content, created_by: session.user.id
      });
    }
    if (result.error) setNotice(result.error.message);
    else { await loadDocs(); go(`/wiki/${encodeURIComponent(cleanTitle)}`); setNotice("문서를 저장했습니다."); }
    setSaving(false);
  }

  if (!supabase) return <SetupScreen />;
  const editingDoc = route.page === "edit" ? current : null;

  return <div className="app-shell">
    <header className="topbar">
      <button className="brand" onClick={() => go("/")}><span className="brand-mark">W</span>개인 위키</button>
      <div className="top-actions">{session ? <><span className="user-email">{session.user.email}</span><button className="small-button" onClick={signOut}>로그아웃</button></> : <button className="small-button" onClick={() => go("/login")}>로그인</button>}</div>
    </header>
    <div className="layout">
      <aside className="sidebar">
        <button className="side-link" onClick={() => go("/")}>⌂　최근 문서</button>
        <button className="side-link" onClick={() => {setTitle("");setContent("");go("/new");}}>＋　새 문서 만들기</button>
        <div className="side-heading">문서 목록</div>
        <input className="search" placeholder="문서 검색" value={query} onChange={e => setQuery(e.target.value)}/>
        <div className="doc-list">{filtered.map(d => <button key={d.id} className={`doc-link ${route.title === d.title ? "active" : ""}`} onClick={() => go(`/wiki/${encodeURIComponent(d.title)}`)}>{d.title}</button>)}
          {!filtered.length && <p className="muted tiny">등록된 문서가 없습니다.</p>}</div>
      </aside>
      <main className="main">
        {notice && <div className="notice">{notice}</div>}
        {route.page === "home" && <section className="welcome">
          <div className="eyebrow">PERSONAL ENCYCLOPEDIA</div><h1>개인 위키</h1>
          <p className="lead">기록하고 싶은 것을 자유롭게 정리하는 공간입니다.</p>
          <div className="welcome-actions"><button className="primary" onClick={() => {setTitle("");setContent("");go("/new");}}>새 문서 작성</button>{!session && <button className="secondary" onClick={() => go("/login")}>로그인</button>}</div>
          <h2 className="section-title">문서 목록 <span>{docs.length}</span></h2>
          {loading ? <p className="muted">불러오는 중...</p> : docs.length ? <div className="home-docs">{docs.map(d => <button className="home-doc" key={d.id} onClick={() => go(`/wiki/${encodeURIComponent(d.title)}`)}><strong>{d.title}</strong><span>최근 수정 {dateText(d.updated_at)}</span></button>)}</div> : <div className="empty">아직 문서가 없습니다. 첫 문서를 만들어 보세요.</div>}
        </section>}
        {route.page === "wiki" && <section className="article">
          {!current ? <div className="empty">문서를 찾을 수 없습니다.</div> : <>
            <div className="article-kicker">문서</div><h1>{current.title}</h1>
            <div className="article-meta"><span>생성 {dateText(current.created_at)}</span><span>최근 수정 {dateText(current.updated_at)}</span></div>
            <div className="article-tools">
            <button className="secondary" onClick={() => go(`/history/${encodeURIComponent(current.title)}`)}>문서 역사</button>
            {isOwner && <button className="secondary" onClick={() => {setTitle(current.title);setContent(current.content);go(`/edit/${encodeURIComponent(current.title)}`);}}>문서 편집</button>}</div>
            <div className="article-body" dangerouslySetInnerHTML={{__html:toWikiHtml(current.content)}} onClick={e => {
              const a = e.target.closest("a");
              if (a?.getAttribute("href")?.startsWith("#/wiki/")) { e.preventDefault(); go(a.getAttribute("href").slice(1)); }
            }}/>
            <div className="article-footer">이 문서는 생성자만 편집할 수 있습니다.</div>
          </>}
        </section>}
        {route.page === "history" && <section className="article">
          {!current ? <div className="empty">문서를 찾을 수 없습니다.</div> : <>
            <div className="article-kicker">문서 역사</div><h1>{current.title}</h1>
            <div className="article-tools">
              <button className="secondary" onClick={() => go(`/wiki/${encodeURIComponent(current.title)}`)}>문서로 돌아가기</button>
            </div>
            <div className="doc-list">
              {revisions.map((r, i) => <div key={r.id} className="home-doc">
                <strong>{dateText(r.created_at)}{i === 0 ? " (현재)" : ""}</strong>
                <span>
                  <button className="small-button" onClick={() => setViewRev(viewRev?.id === r.id ? null : r)}>보기</button>
                  {isOwner && i !== 0 && <button className="small-button" onClick={() => restoreRevision(r)}>이 버전으로 되돌리기</button>}
                </span>
              </div>)}
              {!revisions.length && <p className="muted tiny">기록이 없습니다.</p>}
            </div>
            {viewRev && <div className="article-body" dangerouslySetInnerHTML={{__html: toWikiHtml(viewRev.content)}}/>}
          </>}
        </section>}
        {route.page === "new" && <section className="editor-page"><h1>새 문서 만들기</h1>{!session ? <LoginPrompt/> : <EditorForm {...{title,setTitle,content,setContent,saveDocument,saving}}/>}</section>}
        {route.page === "edit" && <section className="editor-page"><h1>문서 편집</h1>{!session ? <LoginPrompt/> : !editingDoc || editingDoc.created_by !== session.user.id ? <div className="empty">이 문서를 편집할 권한이 없습니다. 문서 생성자만 수정할 수 있습니다.</div> : <EditorForm {...{title,setTitle,content,setContent,saveDocument,saving}} isEdit/>}</section>}
        {route.page === "login" && <section className="auth-page">
          <h1>{authMode === "login" ? "로그인" : "회원가입"}</h1><p className="muted">계정을 만들어 문서를 작성하고 관리하세요.</p>
          <form onSubmit={submitAuth} className="auth-form">
            <label>이메일<input type="email" required value={email} onChange={e=>setEmail(e.target.value)}/></label>
            <label>비밀번호<input type="password" minLength="6" required value={password} onChange={e=>setPassword(e.target.value)}/></label>
            <button className="primary" type="submit">{authMode === "login" ? "로그인" : "회원가입"}</button>
          </form>
          <button className="text-button" onClick={()=>setAuthMode(authMode === "login" ? "signup" : "login")}>{authMode === "login" ? "계정이 없나요? 회원가입" : "이미 계정이 있나요? 로그인"}</button>
        </section>}
      </main>
    </div><footer className="site-footer">개인 위키 · Namu-style Wiki</footer>
  </div>;
}
function EditorForm({title,setTitle,content,setContent,saveDocument,saving,isEdit}) {
  return <form className="editor-form" onSubmit={saveDocument}>
    <label>문서 제목<input value={title} onChange={e=>setTitle(e.target.value)} placeholder="문서 제목" maxLength="100" required/></label>
    <label>본문 <span className="muted">나무위키식 문법 일부 지원</span></label>
    <textarea value={content} onChange={e=>setContent(e.target.value)} placeholder={"== 개요 ==\\n문서 내용을 입력하세요.\\n\\n[[다른 문서]]\\n'''굵은 글씨'''"} rows="20"/>
    <div className="syntax-help"><strong>지원 문법</strong><code>[[문서명]]</code> 내부 링크　<code>[[문서명|표시]]</code> 별칭　<code>'''굵게'''</code> 굵게　<code>''기울임''</code> 기울임　<code>== 제목 ==</code> 제목　<code>* 목록</code> 목록</div>
    <div className="editor-actions"><button className="secondary" type="button" onClick={()=>history.back()}>취소</button><button className="primary" type="submit" disabled={saving}>{saving?"저장 중...":isEdit?"수정 저장":"문서 생성"}</button></div>
  </form>;
}
function LoginPrompt(){return <div className="empty">문서를 만들거나 편집하려면 <a href="#/login">로그인</a>해야 합니다.</div>;}
function SetupScreen(){return <div className="setup-screen"><div className="setup-card"><div className="brand-mark large">W</div><h1>위키 설정이 필요합니다</h1><p>Supabase 프로젝트를 연결하면 위키를 사용할 수 있습니다.</p><ol><li>프로젝트 폴더의 <code>.env.example</code>을 복사해 <code>.env</code>로 이름을 바꾸세요.</li><li>Supabase 프로젝트 URL과 anon key를 입력하세요.</li><li>안내 문서의 SQL을 Supabase SQL Editor에서 실행하세요.</li></ol><p className="muted small">설정이 완료되면 개발 서버를 다시 실행하세요.</p></div></div>;}
createRoot(document.getElementById("root")).render(<App/>);