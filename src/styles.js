/* ZapFunil — folha de estilos do painel (Shadow DOM). Linguagem visual inspirada nas HIG da Apple. */
(function () {
  'use strict';
  const ZF = (self.ZF = self.ZF || {});
  ZF.css = `
:host{all:initial;position:fixed;inset:0;z-index:2147483000;pointer-events:none;
  --blue:#0a84ff;--green:#30d158;--red:#ff453a;--orange:#ff9f0a;
  --font:-apple-system,BlinkMacSystemFont,"SF Pro Text","SF Pro Display","Segoe UI Variable Text","Segoe UI",system-ui,Roboto,"Helvetica Neue",Arial,sans-serif;
  --label:#1c1c1e;--label2:rgba(60,60,67,.64);--label3:rgba(60,60,67,.30);
  --sheet:rgba(247,247,250,.80);--group:rgba(255,255,255,.90);--fill:rgba(120,120,128,.12);--fill2:rgba(120,120,128,.18);
  --sep:rgba(60,60,67,.14);--bubble:rgba(10,132,255,.10);--ring:rgba(10,132,255,.55);
  --shadow:0 24px 70px rgba(0,0,0,.28),0 0 0 .5px rgba(0,0,0,.14);
  --solid:#fff;--dock-h:0px;font-family:var(--font);color:var(--label);font-size:14px;line-height:1.35;-webkit-font-smoothing:antialiased}
:host([data-theme=dark]){--solid:#3a3a3e;--label:#fff;--label2:rgba(235,235,245,.62);--label3:rgba(235,235,245,.30);
  --sheet:rgba(30,30,32,.78);--group:rgba(58,58,62,.62);--fill:rgba(120,120,128,.26);--fill2:rgba(120,120,128,.36);
  --sep:rgba(84,84,88,.6);--bubble:rgba(10,132,255,.26);--shadow:0 24px 70px rgba(0,0,0,.6),0 0 0 .5px rgba(255,255,255,.14)}
*{box-sizing:border-box;font-family:inherit}
button{font:inherit;color:inherit;border:0;background:none;cursor:pointer;padding:0;-webkit-tap-highlight-color:transparent}
button:focus-visible,input:focus-visible,textarea:focus-visible,.row:focus-visible{outline:2px solid var(--ring);outline-offset:2px}
svg{width:1em;height:1em;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round;display:block}
svg .f{fill:currentColor;stroke:none}

/* ---- Launcher ---- */
.launcher{position:absolute;right:0;top:42%;width:34px;height:68px;border-radius:18px 0 0 18px;pointer-events:auto;
  background:var(--sheet);backdrop-filter:blur(24px) saturate(180%);-webkit-backdrop-filter:blur(24px) saturate(180%);
  box-shadow:var(--shadow);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:7px;
  font-size:19px;color:var(--blue);transition:transform .25s cubic-bezier(.2,.9,.25,1),width .25s}
.launcher:hover{transform:translateX(-4px);width:38px}
.launcher[hidden]{display:none}
.launcher svg{font-size:26px}
.ldot{width:8px;height:8px;border-radius:50%;background:var(--label3)}
.ldot.on{background:var(--green)}.ldot.warn{background:var(--orange)}

/* ---- Sheet ---- */
.sheet{position:absolute;right:16px;top:16px;width:392px;max-width:calc(100vw - 32px);
  height:auto;min-height:min(540px,calc(100vh - 32px - var(--dock-h)));max-height:min(760px,calc(100vh - 32px - var(--dock-h)));border-radius:22px;pointer-events:auto;overflow:hidden;
  background:var(--sheet);backdrop-filter:blur(44px) saturate(190%);-webkit-backdrop-filter:blur(44px) saturate(190%);
  box-shadow:var(--shadow);display:flex;flex-direction:column;
  opacity:0;visibility:hidden;transform:translateX(18px) scale(.975);transform-origin:right center;
  transition:opacity .22s ease,transform .32s cubic-bezier(.2,.9,.25,1),visibility 0s .32s}
.sheet[data-open]{opacity:1;visibility:visible;transform:none;transition:opacity .22s ease,transform .32s cubic-bezier(.2,.9,.25,1)}
.body{position:relative;flex:1;min-height:0;display:flex;flex-direction:column}
.screen{flex:1;min-height:0;display:flex;flex-direction:column;animation:fade .2s ease both}
.screen.in-right{animation:inR .34s cubic-bezier(.2,.9,.25,1) both}
.screen.in-left{animation:inL .34s cubic-bezier(.2,.9,.25,1) both}
@keyframes fade{from{opacity:0}to{opacity:1}}
@keyframes inR{from{opacity:0;transform:translateX(28px)}to{opacity:1;transform:none}}
@keyframes inL{from{opacity:0;transform:translateX(-28px)}to{opacity:1;transform:none}}

.bar{display:flex;align-items:center;justify-content:space-between;padding:14px 14px 4px;min-height:52px;gap:8px}
.bar .sp{flex:1}
.ibtn{width:30px;height:30px;border-radius:50%;background:var(--fill);display:grid;place-items:center;font-size:15px;color:var(--label2);transition:background .15s,transform .15s}
.ibtn:hover{background:var(--fill2);color:var(--label)}.ibtn:active{transform:scale(.92)}
.ibtn.sm{width:24px;height:24px;font-size:12px}
.tbtn{color:var(--blue);font-size:15px;font-weight:500;display:inline-flex;align-items:center;gap:2px;padding:6px 4px;border-radius:8px}
.tbtn svg{font-size:18px}.tbtn:active{opacity:.5}.tbtn.bold{font-weight:650}
.saved{font-size:12px;color:var(--label2);opacity:0;transition:opacity .3s}.saved.show{opacity:1}
.ltitle{font-size:30px;font-weight:700;letter-spacing:-.022em;line-height:1.1;padding:2px 18px 8px}
.titleinput{width:100%;background:none;border:0;font-size:26px;font-weight:700;letter-spacing:-.02em;padding:2px 18px 4px;color:var(--label);outline-offset:-2px;border-radius:10px}
.titleinput::placeholder{color:var(--label3)}
.sub{padding:0 18px 10px;color:var(--label2);font-size:13px}
.scroll{flex:1;min-height:0;overflow-y:auto;padding:4px 14px 16px;scrollbar-width:thin;scrollbar-color:var(--label3) transparent;overscroll-behavior:contain}

.chip{display:inline-flex;align-items:center;gap:7px;padding:6px 11px;border-radius:14px;background:var(--fill);font-size:13px;max-width:100%}
.chip span.n{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:550}
.dot{width:8px;height:8px;border-radius:50%;background:var(--label3);flex:none}.dot.on{background:var(--green);box-shadow:0 0 0 3px rgba(48,209,88,.22)}.dot.warn{background:var(--orange)}
.chiprow{padding:0 18px 12px;display:flex;flex-direction:column;align-items:flex-start;gap:8px}
.warnbar{font-size:12.5px;line-height:1.35;color:#8a5a00;background:rgba(255,159,10,.16);border-radius:12px;padding:7px 11px;text-align:left}
.warnbar[hidden]{display:none}
:host([data-theme=dark]) .warnbar{color:#ffd28a}

.gtitle{font-size:13px;color:var(--label2);padding:14px 16px 6px}
.group{background:var(--group);border-radius:14px;overflow:hidden;box-shadow:0 0 0 .5px var(--sep)}
.group+.group,.group+.gtitle{margin-top:12px}
.row{position:relative;display:flex;align-items:center;gap:12px;padding:12px 12px 12px 14px;min-height:52px;text-align:left;width:100%}
.row+.row::before{content:"";position:absolute;top:0;left:14px;right:0;height:.5px;background:var(--sep)}
.row.funnel{cursor:pointer;transition:background .15s}.row.funnel:hover{background:var(--fill)}
.row.funnel+.row::before{left:64px}
.fi{width:38px;height:38px;border-radius:10px;flex:none;display:grid;place-items:center;color:#fff;font-size:20px;background:linear-gradient(160deg,color-mix(in srgb,var(--c) 82%,#fff),var(--c));box-shadow:inset 0 0 0 .5px rgba(0,0,0,.12)}
.meta{flex:1;min-width:0}.meta .t{font-size:15px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.meta .s{font-size:12.5px;color:var(--label2);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;line-height:1.3}
.pill{height:30px;padding:0 15px;border-radius:15px;font-weight:600;font-size:14px;background:var(--blue);color:#fff;flex:none;transition:transform .15s,opacity .2s,filter .15s}
.pill:hover{filter:brightness(1.08)}.pill:active{transform:scale(.95)}.pill:disabled{opacity:.35;cursor:not-allowed;filter:none;transform:none}
.pill.sec{background:var(--fill);color:var(--blue)}.pill.red{background:var(--red)}
.pill.big{height:40px;border-radius:12px;font-size:15px;padding:0 18px}
.chev{color:var(--label3);font-size:17px;flex:none}
.addrow{color:var(--blue);font-weight:550;font-size:15px;gap:10px}.addrow svg{font-size:20px}
.addrow:hover{background:var(--fill)}
.hint{color:var(--label2);font-size:12.5px;padding:10px 16px 0;line-height:1.45}
kbd{font:inherit;font-size:11.5px;background:var(--fill);border-radius:5px;padding:1px 5px}
.card{background:var(--group);border-radius:14px;padding:14px 16px;margin-bottom:12px;box-shadow:0 0 0 .5px var(--sep)}
.card h4{margin:0 0 4px;font-size:15px}.card p{margin:0 0 10px;color:var(--label2);font-size:13px}
.card ol{margin:0 0 12px;padding-left:20px;color:var(--label2);font-size:13px}.card li{margin:3px 0}

/* ---- Editor ---- */
.colors{display:flex;gap:10px;padding:2px 18px 12px}
.cdot{width:24px;height:24px;border-radius:50%;background:var(--c);position:relative;transition:transform .15s}
.cdot:hover{transform:scale(1.12)}
.cdot[aria-pressed=true]::after{content:"";position:absolute;inset:-4px;border-radius:50%;border:2px solid var(--c);opacity:.9}
.step{background:var(--group);border-radius:14px;padding:10px 12px 12px;box-shadow:0 0 0 .5px var(--sep);transition:box-shadow .2s,opacity .2s}
.step.dragging{opacity:.4}.step.drop-before{box-shadow:0 -3px 0 0 var(--blue)}.step.drop-after{box-shadow:0 3px 0 0 var(--blue)}
.sh{display:flex;align-items:center;gap:8px;margin-bottom:8px}
.grip{color:var(--label3);cursor:grab;font-size:18px;padding:2px;touch-action:none}.grip:active{cursor:grabbing}
.stype{display:flex;align-items:center;gap:7px;font-weight:600;font-size:13.5px;flex:1}
.sico{width:24px;height:24px;border-radius:7px;display:grid;place-items:center;color:#fff;font-size:14px;flex:none}
.sico.text{background:var(--blue)}.sico.image{background:#34c759}.sico.audio{background:var(--orange)}.sico.video{background:#bf5af2}
.bubble{width:100%;resize:none;border:0;background:var(--bubble);color:var(--label);border-radius:18px 18px 5px 18px;padding:10px 13px;font-size:14px;line-height:1.4;min-height:58px;max-height:240px;overflow-y:auto}
.bubble::placeholder{color:var(--label2)}
.bubble.cap{border-radius:14px;min-height:40px;margin-top:8px;font-size:13.5px}
.vars{display:flex;gap:6px;margin-top:8px;flex-wrap:wrap;align-items:center}
.vars .lab{font-size:12px;color:var(--label2);margin-right:2px}
.vchip{font-size:12px;padding:3px 9px;border-radius:11px;background:var(--fill);color:var(--blue);font-weight:550}.vchip:hover{background:var(--fill2)}
.thumbrow{display:flex;gap:10px;align-items:center}
.thumb{width:76px;height:76px;border-radius:12px;object-fit:cover;background:var(--fill);flex:none;box-shadow:0 0 0 .5px var(--sep)}
.tinfo{flex:1;min-width:0}.tinfo .nm{font-weight:550;font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.tinfo .sz{font-size:12px;color:var(--label2);margin:1px 0 6px}
.drop{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;height:92px;border-radius:12px;border:1.5px dashed var(--label3);color:var(--label2);font-size:13px;cursor:pointer;transition:all .15s;text-align:center;padding:0 10px}
.drop svg{font-size:22px;color:var(--blue)}.drop:hover,.drop.over{border-color:var(--blue);background:var(--bubble);color:var(--label)}
.drop input{display:none}
.duo{display:flex;gap:8px}.duo>*{flex:1}
.pick{height:64px;border-radius:12px;background:var(--fill);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;font-size:13px;font-weight:550;color:var(--label);transition:background .15s,transform .1s}
.pick:hover{background:var(--fill2)}.pick:active{transform:scale(.97)}.pick svg{font-size:20px;color:var(--blue)}.pick.rec svg{color:var(--red)}
.pick input{display:none}
.player{display:flex;align-items:center;gap:10px;background:var(--bubble);border-radius:22px;padding:7px 14px 7px 7px}
.pbtn{width:32px;height:32px;border-radius:50%;background:var(--blue);color:#fff;display:grid;place-items:center;font-size:14px;flex:none}.pbtn:active{transform:scale(.92)}
.wave{flex:1;display:flex;align-items:center;gap:2px;height:30px;min-width:0}
.wave i{flex:1;max-width:5px;border-radius:2px;background:var(--label3);transition:background .1s}.wave i.p{background:var(--blue)}
.tm{font-size:12px;color:var(--label2);font-variant-numeric:tabular-nums;flex:none}
.arow{display:flex;gap:14px;margin-top:8px;font-size:13px}.arow .tbtn{font-size:13px;padding:2px 2px}.arow .tbtn.red{color:var(--red)}
.warn{margin-top:8px;font-size:12px;color:var(--orange)}
.busy{display:flex;align-items:center;gap:9px;height:56px;color:var(--label2);font-size:13px}
.spin{width:16px;height:16px;border-radius:50%;border:2px solid var(--label3);border-top-color:var(--blue);animation:rot .8s linear infinite}
@keyframes rot{to{transform:rotate(360deg)}}
.recrow{display:flex;align-items:center;gap:10px;background:rgba(255,69,58,.12);border-radius:14px;padding:10px 12px}
.recdot{width:10px;height:10px;border-radius:50%;background:var(--red);animation:pulse 1.1s ease-in-out infinite}
@keyframes pulse{50%{opacity:.35;transform:scale(.8)}}
.rect{flex:1;font-variant-numeric:tabular-nums;font-weight:600}
.gap{display:flex;flex-direction:column;gap:6px;justify-content:center;align-items:center;padding:6px 0;position:relative}
.gap::before{content:"";position:absolute;left:50%;top:0;bottom:0;width:1.5px;background:var(--sep);transform:translateX(-50%)}
.gwait{position:relative;display:flex;flex-direction:column;gap:6px;align-items:center;background:var(--solid);border-radius:14px;padding:4px 8px;box-shadow:0 0 0 .5px var(--sep);font-size:12.5px;color:var(--label2)}
.gwait select,.gwait input{font:inherit;color:var(--label);background:var(--fill);border:0;border-radius:8px;padding:5px 8px}
.gwait option{color:#000;background:#fff}
.gwait input[type=text]{width:230px}.gwait input[type=number]{width:54px;margin:0 6px;text-align:center}
.stepper{position:relative;display:inline-flex;align-items:center;gap:2px;background:var(--solid);border-radius:16px;padding:2px;box-shadow:0 0 0 .5px var(--sep);backdrop-filter:blur(10px);font-size:12.5px;color:var(--label2)}
.stepper .lbl{display:flex;align-items:center;gap:5px;padding:0 4px 0 9px}.stepper .lbl svg{font-size:13px}
.stepper button{width:24px;height:24px;border-radius:50%;display:grid;place-items:center;font-size:14px;color:var(--blue);font-weight:700}.stepper button:hover{background:var(--fill)}
.stepper .gv{min-width:44px;text-align:center;color:var(--label);font-weight:600;font-variant-numeric:tabular-nums}
.tiles{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:10px;animation:fade .2s both}
.tile{background:var(--group);border-radius:14px;padding:12px 6px 10px;display:flex;flex-direction:column;align-items:center;gap:7px;font-size:13px;font-weight:550;box-shadow:0 0 0 .5px var(--sep);transition:transform .12s,background .15s}
.tile:hover{background:var(--fill)}.tile:active{transform:scale(.96)}
.tile .sico{width:34px;height:34px;border-radius:10px;font-size:18px}
.dangerbtn{color:var(--red);width:100%;padding:13px;font-size:15px;font-weight:500}.dangerbtn:hover{background:var(--fill)}
.footbar{display:flex;gap:8px;padding:10px 14px 14px;border-top:.5px solid var(--sep);background:var(--sheet)}
.footbar .pill{flex:1;display:flex;align-items:center;justify-content:center;gap:7px}
.footbar .pill svg{font-size:16px}

/* ---- Ajustes ---- */
.srow{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:11px 14px;min-height:46px}
.srow+.srow::before{left:14px}
.srow .lt{flex:1;min-width:0}.srow .lt b{display:block;font-weight:500;font-size:14.5px}.srow .lt small{display:block;color:var(--label2);font-size:12px;margin-top:1px;line-height:1.35}
.srow .val{color:var(--label2);font-size:13.5px;text-align:right;max-width:55%;word-break:break-word}
.srow.tap{cursor:pointer;color:var(--blue);font-weight:500}.srow.tap:hover{background:var(--fill)}
.sw{position:relative;width:46px;height:28px;border-radius:14px;background:var(--fill2);flex:none;transition:background .22s}
.sw::after{content:"";position:absolute;top:2px;left:2px;width:24px;height:24px;border-radius:50%;background:#fff;box-shadow:0 2px 5px rgba(0,0,0,.3);transition:transform .22s cubic-bezier(.3,1.3,.5,1)}
.sw[aria-checked=true]{background:var(--green)}.sw[aria-checked=true]::after{transform:translateX(18px)}
.srow input[type=file]{display:none}

/* ---- Follow-ups ---- */
.seg{display:flex;gap:2px;margin:0 14px 12px;padding:2px;border-radius:10px;background:var(--fill)}
.seg button{flex:1;height:30px;border-radius:8px;font-size:13.5px;font-weight:550;color:var(--label2)}.seg button[aria-pressed=true]{background:var(--solid);color:var(--label);box-shadow:0 1px 3px rgba(0,0,0,.14)}
.fld{font:inherit;font-size:13.5px;color:var(--label);background:var(--fill);border:0;border-radius:8px;padding:6px 8px;min-width:0;max-width:190px}.fld option{color:#000;background:#fff}
.fld[type=number]{width:64px;text-align:center}
.ffilter{display:flex;gap:8px;margin-bottom:10px}.ffilter .fld{flex:1}
.meta>span{display:block}.meta>span.s{display:-webkit-box}
.lead-open{flex:1;min-width:0;display:flex;align-items:center;gap:12px;text-align:left}
.fwait{display:flex;align-items:center;gap:8px;margin-bottom:8px;font-size:13px;color:var(--label2)}
.fprev{white-space:pre-wrap;word-break:break-word;font-size:14px;margin:0}

:host([data-theme=dark]) .fld{color-scheme:dark}
.launcher.fu{top:calc(42% + 78px);height:52px;gap:3px;color:var(--orange)}.launcher.fu svg{font-size:20px}
.launcher.au{top:calc(42% + 140px);height:52px;color:var(--green)}.launcher.au svg{font-size:20px}
.autos{position:fixed;inset:auto 46px auto auto;top:min(42%,calc(100vh - 340px));margin:0;width:290px;max-height:320px;overflow-y:auto;padding:0;border:0;border-radius:16px;pointer-events:auto;color:var(--label);background:var(--solid);box-shadow:var(--shadow)}
.autos .arow{display:flex;align-items:center;padding-right:12px}.autos .arow+.arow{border-top:.5px solid var(--sep)}.autos .arow .row{flex:1;min-width:0}.autos .arow .pill{flex:none}
.autos .gtitle{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.autos .row:hover:enabled{background:var(--fill)}.autos .row:disabled{opacity:.55;cursor:default}
.launcher .fn{font-size:11px;font-weight:700;line-height:1;font-variant-numeric:tabular-nums}.launcher .fn:empty{display:none}
.quick{flex-wrap:wrap;gap:6px;min-height:0;padding:10px 14px}.quick .vchip{padding:6px 11px;border-radius:14px}
.lead .st-error,.lead .st-late,.lead .st-optout{color:var(--red)}.lead .st-done{color:var(--green)}
.nudges{position:relative;width:100%;background:var(--solid);border-radius:14px;padding:10px 12px;box-shadow:0 0 0 .5px var(--sep);border-left:3px solid var(--orange)}
.nudges .nt{font-weight:600;font-size:13px;margin-bottom:8px}.nudges .nh{font-size:12px;color:var(--label2);margin-top:2px}
.nudge{padding:10px 0;border-top:.5px solid var(--sep)}.nudge .fwait{gap:6px}.nudge .fld[type=number]{width:52px}.nudge .sp{flex:1}

/* ---- Dock de envios ---- */
.dock{position:absolute;right:16px;bottom:16px;width:392px;max-width:calc(100vw - 32px);max-height:40vh;overflow-y:auto;display:flex;flex-direction:column;gap:8px;pointer-events:none}
.job{pointer-events:auto;background:var(--sheet);backdrop-filter:blur(40px) saturate(190%);-webkit-backdrop-filter:blur(40px) saturate(190%);border-radius:16px;padding:11px 12px 12px 14px;box-shadow:var(--shadow);animation:rise .3s cubic-bezier(.2,.9,.25,1) both}
@keyframes rise{from{opacity:0;transform:translateY(12px) scale(.98)}to{opacity:1;transform:none}}
.jh{display:flex;align-items:center;gap:8px}
.jt{flex:1;min-width:0;font-weight:600;font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.jt span{font-weight:400;color:var(--label2)}
.js{font-size:12.5px;color:var(--label2);margin:2px 0 8px;display:flex;align-items:center;gap:6px}
.job[data-state=done] .js{color:var(--green)}.job[data-state=error] .js,.job[data-state=error] .je{color:var(--red)}
.prog{height:5px;border-radius:3px;background:var(--fill);overflow:hidden}
.prog i{display:block;height:100%;border-radius:3px;background:var(--c,var(--blue));transition:width .45s cubic-bezier(.2,.9,.25,1)}
.job[data-state=running] .prog i{background-image:linear-gradient(90deg,transparent,rgba(255,255,255,.45),transparent);background-size:60px 100%;background-repeat:no-repeat;animation:shine 1.4s linear infinite}
@keyframes shine{from{background-position:-60px 0}to{background-position:260px 0}}
.je{font-size:12.5px;margin-top:8px;line-height:1.4;word-break:break-word}
.jn{font-size:12.5px;margin-top:8px;color:var(--orange);line-height:1.4}
.jbtns{display:flex;gap:8px;margin-top:9px}.jbtns .pill{height:28px;font-size:13px}

/* ---- Toast / Menu / Alert ---- */
.toasts{position:absolute;top:18px;left:50%;transform:translateX(-50%);display:flex;flex-direction:column;gap:8px;align-items:center}
.toast{pointer-events:none;background:rgba(40,40,44,.92);color:#fff;padding:9px 16px;border-radius:20px;font-size:13.5px;font-weight:500;box-shadow:0 8px 30px rgba(0,0,0,.35);animation:rise .28s cubic-bezier(.2,.9,.25,1) both;max-width:min(420px,90vw);text-align:center}
.toast.err{background:rgba(190,40,32,.95)}
.menu{position:absolute;z-index:5;min-width:190px;background:var(--sheet);backdrop-filter:blur(40px) saturate(190%);-webkit-backdrop-filter:blur(40px) saturate(190%);border-radius:14px;padding:5px;box-shadow:var(--shadow);animation:pop .16s ease-out both;transform-origin:top right}
@keyframes pop{from{opacity:0;transform:scale(.92)}to{opacity:1;transform:none}}
.mi{display:flex;align-items:center;justify-content:space-between;width:100%;padding:9px 11px;border-radius:9px;font-size:14px;text-align:left}
.mi:hover{background:var(--blue);color:#fff}.mi.danger{color:var(--red)}.mi.danger:hover{background:var(--red);color:#fff}.mi:disabled{opacity:.35;pointer-events:none}.mi svg{font-size:16px}
.scrim{position:absolute;inset:0;z-index:6;background:rgba(0,0,0,.32);display:grid;place-items:center;animation:fade .18s both;padding:20px}
.alert{width:282px;background:var(--sheet);backdrop-filter:blur(40px) saturate(190%);-webkit-backdrop-filter:blur(40px) saturate(190%);border-radius:16px;box-shadow:var(--shadow);overflow:hidden;text-align:center;animation:pop .22s cubic-bezier(.2,.9,.25,1) both;transform-origin:center}
.alert .at{font-weight:650;font-size:15.5px;padding:18px 18px 4px}.alert .am{padding:0 18px 16px;font-size:13px;color:var(--label2)}
.alert .ab{display:flex;border-top:.5px solid var(--sep)}.alert .ab button{flex:1;padding:13px 6px;font-size:15px;color:var(--blue)}
.alert .ab button+button{border-left:.5px solid var(--sep);font-weight:650}.alert .ab button:hover{background:var(--fill)}.alert .ab .danger{color:var(--red)}

@media (max-width:520px){.sheet,.dock{right:8px;width:calc(100vw - 16px)}}
@media (prefers-reduced-motion:reduce){*{animation-duration:.01ms!important;transition-duration:.01ms!important}}
`;
})();
