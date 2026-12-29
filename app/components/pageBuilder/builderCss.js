// Styles for the Page Builder editor (BuilderEditor.jsx). Everything is
// scoped under .tr-pb so nothing leaks into the rest of the admin.
export const BUILDER_CSS = `
.tr-pb{position:fixed;inset:0;z-index:200;display:flex;flex-direction:column;background:#f1f1f1;color:#303030;font-family:Inter,-apple-system,BlinkMacSystemFont,"San Francisco","Segoe UI",Roboto,"Helvetica Neue",sans-serif;font-size:13px;-webkit-font-smoothing:antialiased}
.tr-pb *{box-sizing:border-box}
.tr-pb button{font:inherit}
.tr-pb-top{height:52px;flex-shrink:0;display:flex;align-items:center;gap:6px;padding:0 10px;background:#fff;border-bottom:1px solid #e3e3e3}
.tr-pb-name{width:180px;min-width:90px;border:1px solid transparent;border-radius:8px;padding:6px 8px;font-size:13.5px;font-weight:600;color:#303030;background:transparent}
.tr-pb-name:hover{border-color:#e3e3e3}
.tr-pb-name:focus{outline:none;border-color:#303030;background:#fff}
.tr-pb-spacer{flex:1}
.tr-pb-status{font-size:12px;color:#616161;white-space:nowrap;margin-right:4px}
.tr-pb-status.is-error{color:#8e1f0b}
.tr-pb-icon-btn{width:32px;height:32px;flex-shrink:0;display:inline-flex;align-items:center;justify-content:center;border:none;border-radius:8px;background:transparent;color:#4a4a4a;cursor:pointer;padding:0}
.tr-pb-icon-btn:hover:not(:disabled){background:#f1f1f1}
.tr-pb-icon-btn.is-on{background:#ebebeb;color:#303030}
.tr-pb-icon-btn:disabled{opacity:.35;cursor:default}
.tr-pb-btn{height:32px;padding:0 12px;border:1px solid #d4d4d4;border-radius:8px;background:#fff;color:#303030;font-weight:600;cursor:pointer;white-space:nowrap;box-shadow:0 1px 0 rgba(0,0,0,.05)}
.tr-pb-btn:hover:not(:disabled){background:#f7f7f7}
.tr-pb-btn:disabled{opacity:.55;cursor:default}
.tr-pb-btn.is-primary{background:#303030;border-color:#303030;color:#fff}
.tr-pb-btn.is-primary:hover:not(:disabled){background:#1a1a1a}
.tr-pb-seg{display:inline-flex;gap:2px;padding:2px;border:1px solid #e3e3e3;border-radius:8px;background:#f7f7f7}
.tr-pb-seg button{border:none;background:transparent;border-radius:6px;padding:5px 10px;cursor:pointer;color:#616161;font-weight:600;display:inline-flex;align-items:center;justify-content:center}
.tr-pb-seg button.is-on{background:#fff;color:#303030;box-shadow:0 1px 2px rgba(0,0,0,.12)}
.tr-pb-devices button{padding:4px 8px}
.tr-pb-zoom{height:32px;border:1px solid #e3e3e3;border-radius:8px;background:#fff;padding:0 6px;font-size:12.5px;color:#303030}
.tr-pb-error{background:#fee8eb;color:#8e1f0b;border-bottom:1px solid #fcc9d0;padding:8px 14px;font-size:12.5px}
.tr-pb-body{flex:1;min-height:0;display:flex}
.tr-pb-left,.tr-pb-right{background:#fff;display:flex;flex-direction:column;min-height:0;flex-shrink:0}
.tr-pb-left{width:244px;border-right:1px solid #e3e3e3}
.tr-pb-right{width:300px;border-left:1px solid #e3e3e3}
.tr-pb-scroll{flex:1;min-height:0;overflow-y:auto}
.tr-pb-tabs{display:flex;border-bottom:1px solid #e3e3e3;background:#fff;position:sticky;top:0;z-index:1}
.tr-pb-tabs button{flex:1;border:none;background:none;padding:11px 4px 10px;font-size:12.5px;font-weight:600;color:#616161;cursor:pointer;border-bottom:2px solid transparent;margin-bottom:-1px;white-space:nowrap}
.tr-pb-tabs button.is-on{color:#303030;border-bottom-color:#303030}
.tr-pb-pane{padding:12px}
.tr-pb-group{margin-top:14px}
.tr-pb-group-title{font-size:12.5px;font-weight:650;color:#303030;margin-bottom:8px}
.tr-pb-subtitle{font-size:12.5px;font-weight:650;color:#303030;margin:18px 0 8px;padding-top:12px;border-top:1px solid #ebebeb}
.tr-pb-grid{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.tr-pb-tile{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;min-height:64px;padding:8px 4px;border:1px solid #e3e3e3;border-radius:10px;background:#fff;color:#303030;font-size:11.5px;cursor:grab;text-align:center;line-height:1.2}
.tr-pb-tile:hover{border-color:#8a8a8a;background:#fafafa}
.tr-pb-tile-icon{line-height:0;color:#4a4a4a;min-height:16px}
.tr-pb-input{width:100%;min-width:0;border:1px solid #8a8a8a;border-radius:8px;padding:6px 8px;font-size:13px;color:#303030;background:#fff}
.tr-pb-input:focus{outline:2px solid #005bd3;outline-offset:-1px;border-color:transparent}
textarea.tr-pb-input{resize:vertical;line-height:1.45}
.tr-pb-mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px}
.tr-pb-field{margin-bottom:12px}
.tr-pb-label{font-size:12.5px;color:#303030;margin-bottom:4px}
.tr-pb-hint,.tr-pb-muted{font-size:12px;color:#616161;line-height:1.45}
.tr-pb-hint{margin-top:4px}
.tr-pb-note{margin:10px 0 0;padding:8px 10px;border-radius:8px;background:#f1f1f1;font-size:12px;color:#4a4a4a;line-height:1.4}
.tr-pb-row{display:flex;gap:6px;align-items:center}
.tr-pb-range{display:flex;align-items:center;gap:8px}
.tr-pb-range input[type=range]{flex:1;min-width:0;accent-color:#303030}
.tr-pb-range-num{display:flex;align-items:center;gap:3px;width:78px;flex-shrink:0}
.tr-pb-unit{font-size:11.5px;color:#616161}
.tr-pb-color{display:flex;gap:6px;align-items:center;flex:1;min-width:0}
.tr-pb-color input[type=color]{width:32px;height:32px;padding:2px;border:1px solid #d4d4d4;border-radius:8px;background:#fff;flex-shrink:0;cursor:pointer}
.tr-pb-toggle{display:flex;align-items:center;gap:8px;cursor:pointer;font-size:12.5px;color:#303030}
.tr-pb-toggle input{position:absolute;opacity:0;width:1px;height:1px}
.tr-pb-switch{width:30px;height:18px;border-radius:9px;background:#c4c4c4;position:relative;flex-shrink:0;transition:background .15s}
.tr-pb-switch::after{content:"";position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:50%;background:#fff;transition:transform .15s}
.tr-pb-toggle input:checked+.tr-pb-switch{background:#303030}
.tr-pb-toggle input:checked+.tr-pb-switch::after{transform:translateX(12px)}
.tr-pb-toggle input:focus-visible+.tr-pb-switch{outline:2px solid #005bd3;outline-offset:2px}
.tr-pb-four{display:grid;grid-template-columns:repeat(4,1fr);gap:4px}
.tr-pb-four label{display:flex;flex-direction:column;gap:2px;font-size:10.5px;color:#616161}
.tr-pb-four input{padding:5px 4px;text-align:center}
.tr-pb-img-preview{width:100%;height:90px;object-fit:cover;border-radius:8px;border:1px solid #e3e3e3;margin-bottom:6px}
.tr-pb-upload{display:flex;align-items:center;justify-content:center;padding:7px;border:1px dashed #8a8a8a;border-radius:8px;cursor:pointer;margin-bottom:6px;font-size:12.5px}
.tr-pb-layer{display:flex;align-items:center;gap:2px;border-radius:8px;padding-right:2px}
.tr-pb-layer:hover{background:#f7f7f7}
.tr-pb-layer.is-sel{background:#eaf4ff}
.tr-pb-layer.is-hidden .tr-pb-layer-name{opacity:.45}
.tr-pb-layer-name,.tr-pb-saved-name{flex:1;min-width:0;display:flex;align-items:center;gap:8px;border:none;background:none;padding:7px 4px;cursor:pointer;text-align:left;color:#303030;font-size:12.5px}
.tr-pb-layer-icon{width:18px;display:inline-flex;justify-content:center;color:#616161;flex-shrink:0}
.tr-pb-ellipsis{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tr-pb-saved{display:flex;align-items:center;border:1px solid #e3e3e3;border-radius:8px;margin-bottom:6px;padding-left:4px}
.tr-pb-template{display:flex;flex-direction:column;gap:2px;width:100%;text-align:left;border:1px solid #e3e3e3;border-radius:10px;background:#fff;padding:9px 10px;margin-bottom:6px;cursor:pointer;color:#303030}
.tr-pb-template:hover{border-color:#005bd3}
.tr-pb-template span{font-size:12px;color:#616161}
.tr-pb-center{flex:1;min-width:0;display:flex;flex-direction:column;position:relative}
.tr-pb-stage{flex:1;min-height:0;overflow:auto;padding:24px 20px 80px}
.tr-pb-page{margin:0 auto;max-width:none;background:#fff;border-radius:6px;box-shadow:0 1px 3px rgba(0,0,0,.12);padding:20px;min-height:200px;color:#1a1a1a;font-family:inherit}
.tr-pb-node{position:relative;outline:1px solid transparent;outline-offset:2px;border-radius:2px;cursor:pointer}
.tr-pb-node:hover{outline-color:#9ec5ff}
.tr-pb-node.is-sel{outline:2px solid #005bd3}
.tr-pb-node.is-hidden>.tr-block{opacity:.35}
.tr-pb-hidden-note{position:absolute;right:4px;top:4px;z-index:2;font-size:11px;background:#303030;color:#fff;border-radius:6px;padding:2px 6px}
.tr-pb-toolbar{position:absolute;left:-2px;bottom:100%;margin-bottom:4px;z-index:5;display:flex;align-items:center;gap:1px;background:#005bd3;color:#fff;border-radius:6px;padding:2px;box-shadow:0 2px 6px rgba(0,0,0,.2);white-space:nowrap}
.tr-pb-toolbar-name{display:inline-flex;align-items:center;gap:4px;font-size:11.5px;font-weight:600;padding:0 6px;cursor:grab}
.tr-pb-toolbar button{width:24px;height:24px;display:inline-flex;align-items:center;justify-content:center;border:none;border-radius:4px;background:transparent;color:#fff;cursor:pointer;padding:0}
.tr-pb-toolbar button:hover{background:rgba(255,255,255,.2)}
.tr-pb-drop{height:6px;margin:-3px 0;position:relative;z-index:3}
.tr-pb-drop.is-on{height:4px;margin:2px 0;background:#005bd3;border-radius:2px}
.tr-pb-col{min-height:40px}
.tr-pb-col.is-empty{border:1px dashed #b5b5b5;border-radius:8px;padding:6px;background:rgba(0,0,0,.015)}
.tr-pb-col-add{width:100%;border:none;background:none;color:#616161;font-size:12px;padding:10px 4px;cursor:pointer}
.tr-pb-empty{border:1.5px dashed #b5b5b5;border-radius:10px;padding:60px 20px;text-align:center;color:#616161;font-size:14px}
.tr-pb-inline-edit{outline:none;cursor:text;background:#f4f8ff}
.tr-pb-menu{position:fixed;z-index:400;width:210px;background:#fff;border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.18),0 0 0 1px rgba(0,0,0,.06);padding:4px}
.tr-pb-menu button{width:100%;display:flex;justify-content:space-between;align-items:center;border:none;background:none;border-radius:6px;padding:7px 10px;cursor:pointer;color:#303030;font-size:12.5px;text-align:left}
.tr-pb-menu button:hover:not(:disabled){background:#f1f1f1}
.tr-pb-menu button:disabled{color:#b5b5b5;cursor:default}
.tr-pb-menu button.is-danger{color:#c70a24}
.tr-pb-menu kbd{font-family:inherit;font-size:11px;color:#8a8a8a}
.tr-pb-menu-sep{height:1px;background:#ebebeb;margin:4px 0}
.tr-pb-code{position:absolute;left:0;right:0;bottom:0;background:#1a1a1a;color:#e3e3e3;z-index:6;box-shadow:0 -4px 16px rgba(0,0,0,.2);display:flex;flex-direction:column}
.tr-pb-code-bar{display:flex;align-items:center;gap:4px;padding:6px 10px;border-bottom:1px solid #2e2e2e}
.tr-pb-code-bar button{border:none;background:none;color:#e3e3e3;padding:5px 9px;border-radius:6px;cursor:pointer;font-size:12px}
.tr-pb-code-bar button:hover{background:#333}
.tr-pb-code-tabs{display:flex;gap:2px}
.tr-pb-code-tabs button{color:#b5b5b5}
.tr-pb-code-tabs button.is-on{background:#333;color:#fff}
.tr-pb-code-edit{display:flex;height:220px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;line-height:18px}
.tr-pb-code-gutter{width:42px;flex-shrink:0;overflow:hidden;padding:10px 8px 10px 0;text-align:right;color:#6b6b6b;user-select:none}
.tr-pb-code-edit textarea{flex:1;min-width:0;border:none;outline:none;resize:none;background:transparent;color:#e3e3e3;padding:10px 14px 10px 6px;font:inherit;line-height:18px;white-space:pre;overflow:auto;tab-size:2}
.tr-pb-code-edit textarea::placeholder{color:#6b6b6b}
.tr-pb-code-chips{display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:7px 10px;border-top:1px solid #2e2e2e;font-size:11.5px;color:#9a9a9a}
.tr-pb-code-chips button{border:1px solid #3d3d3d;background:#242424;color:#e3e3e3;border-radius:5px;padding:2px 7px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11px;cursor:pointer}
.tr-pb-code-chips button:hover{border-color:#6b6b6b}
.tr-pb-code-foot{padding:7px 12px;border-top:1px solid #2e2e2e;font-size:11.5px;color:#9a9a9a}
.tr-pb-code-err{color:#ffb4a9;padding:6px 14px 8px;font-size:12px}
.tr-pb-code-foot .tr-pb-code-err{padding:2px 0}
.tr-pb-stage.is-preview{display:flex;flex-direction:column;align-items:center;padding:24px 20px;overflow:hidden;position:relative}
.tr-pb-frame{flex:1;min-height:0;max-width:100%;border:none;background:#fff;border-radius:6px;box-shadow:0 1px 3px rgba(0,0,0,.12);display:block}
.tr-pb-preview-err{position:absolute;left:50%;bottom:16px;transform:translateX(-50%);max-width:560px;width:calc(100% - 40px);background:#fee8eb;color:#8e1f0b;border:1px solid #fcc9d0;border-radius:10px;padding:10px 14px;font-size:12.5px;box-shadow:0 4px 14px rgba(0,0,0,.12)}
.tr-pb-size-note{display:flex;flex-direction:column;align-items:flex-start;gap:4px;margin:10px 0 12px;font-size:12px;color:#616161;line-height:1.4}
.tr-pb-link{border:none;background:none;padding:0;color:#005bd3;font-size:12px;cursor:pointer;text-decoration:underline}
.tr-pb-seg-full{display:flex;width:100%}
.tr-pb-seg-full button{flex:1}
.tr-pb-hint code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11px;background:#f1f1f1;border-radius:4px;padding:0 3px}
.tr-pb-cards{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.tr-pb-cards button{display:flex;flex-direction:column;gap:6px;padding:6px;border:1.5px solid #e3e3e3;border-radius:10px;background:#f7f7f7;cursor:pointer;text-align:left;overflow:hidden}
.tr-pb-cards button:hover{border-color:#8a8a8a}
.tr-pb-cards button.is-on{border-color:#005bd3;box-shadow:0 0 0 1px #005bd3;background:#f2f7fe}
.tr-pb-cards-sample{display:block;height:104px;overflow:hidden;pointer-events:none}
.tr-pb-cards-sample>.trc{zoom:.5;height:auto;min-height:200px}
.tr-pb-cards-name{font-size:11.5px;font-weight:600;color:#303030}
.tr-pb-widgets .tr-pb-tile{min-height:58px}
@media (max-width:1100px){.tr-pb-left{width:280px}}
@media (max-width:760px){
  .tr-pb-top{flex-wrap:wrap;height:auto;padding:6px 8px;row-gap:6px}
  .tr-pb-name{width:120px}
  .tr-pb-status{display:none}
  .tr-pb-body{flex-direction:column}
  .tr-pb-left{width:100%;max-height:42vh;border-right:none;border-bottom:1px solid #e3e3e3}
  .tr-pb-stage{padding:14px 8px 60px}
}
`;
