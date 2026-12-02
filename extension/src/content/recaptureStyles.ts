// Estilos del panel de recaptura (viven dentro del Shadow DOM: no heredan ni pisan los de la página).
export const RECAPTURE_STYLES = `
:host{all:initial}
*{box-sizing:border-box}
.hl{position:fixed;pointer-events:none;border:2px solid #d4a017;background:rgba(212,160,23,.18);z-index:2147483646;display:none}
.hl .tag{position:absolute;left:-2px;top:-22px;background:#d4a017;color:#14110f;font:11px/1.6 system-ui,sans-serif;padding:0 6px;border-radius:3px;white-space:nowrap;max-width:60vw;overflow:hidden;text-overflow:ellipsis}
.panel{position:fixed;width:400px;max-width:calc(100vw - 16px);max-height:calc(100vh - 16px);overflow:auto;z-index:2147483647;
  background:#14110f;color:#f5ecd7;font:13px/1.45 system-ui,sans-serif;border:1px solid #d4a017;border-radius:8px;
  box-shadow:0 6px 24px rgba(0,0,0,.55)}
@media (prefers-reduced-motion:no-preference){.panel.enter{animation:in .16s ease-out}@keyframes in{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}}
.hdr{display:flex;align-items:center;gap:6px;padding:8px 10px;background:#241d17;border-bottom:1px solid #3a322b;cursor:move;position:sticky;top:0;user-select:none}
.hdr:focus-visible{outline:2px solid #fff;outline-offset:-2px}
.hdr h1{font-size:14px;margin:0;color:#d4a017;flex:1}
.body{padding:10px}
.meta{color:#b8ad95;font-size:12px;word-break:break-all;margin-bottom:6px}
.field{border-top:1px solid #3a322b;padding:8px 0}
.field:first-of-type{border-top:0}
.fh{display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap}
.fn{font-weight:600}
.st{font-size:12px;padding:0 6px;border-radius:8px;border:1px solid currentColor}
.st.ok{color:#7bd88f}.st.unset{color:#f2c14e}.st.broken{color:#ff8a80}.st.draft{color:#8ab4f8}
.row{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}
code{font:11px ui-monospace,monospace;background:#2a2420;padding:1px 4px;border-radius:3px;word-break:break-all;display:inline-block;max-width:100%}
.val{margin-top:4px;word-break:break-word}
.warn{color:#f2c14e;font-size:12px;margin-top:4px}
.err{color:#ff8a80}
.ok{color:#7bd88f}
.cand{margin-top:6px;padding:8px;border:1px dashed #d4a017;border-radius:6px;background:#1c1713}
button,select,input[type=text]{font:inherit}
button{cursor:pointer;border:1px solid #d4a017;background:#2a2420;color:#f5ecd7;border-radius:4px;padding:3px 8px}
button:hover{background:#3a2f26}
button:focus-visible,select:focus-visible,input:focus-visible{outline:2px solid #fff;outline-offset:2px}
button.primary{background:#d4a017;color:#14110f;font-weight:600}
button:disabled{opacity:.5;cursor:default}
button.ico{padding:2px 7px}
select,input[type=text]{background:#2a2420;color:#f5ecd7;border:1px solid #5a4a3a;border-radius:4px;padding:3px 5px;max-width:100%}
label{display:block;font-size:12px;margin-top:4px;color:#b8ad95}
.foot{position:sticky;bottom:0;background:#241d17;border-top:1px solid #3a322b;padding:8px 10px}
.msg{margin-top:6px;min-height:1em}
.result{margin-top:6px;padding:6px;background:#1c1713;border-radius:4px;font-size:12px}
`;
