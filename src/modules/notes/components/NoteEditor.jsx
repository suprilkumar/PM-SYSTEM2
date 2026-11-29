// src/modules/notes/components/NoteEditor.jsx
"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import EditorToolbar from "./EditorToolbar";
import { editorToPlainText } from "../lib/editor";
import { cn } from "@/core/utils/cn";

export default function NoteEditor({ initialHtml = "", onChange }) {
  const ref = useRef(null);
  const [showToolbar, setShowToolbar] = useState(true);

  useEffect(() => {
    if (ref.current && ref.current.innerHTML !== initialHtml) {
      ref.current.innerHTML = initialHtml || "";
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const emitChange = () => {
    if (!ref.current) return;
    const html = ref.current.innerHTML;
    const plainText = editorToPlainText(html);
    onChange?.({ html, plainText });
  };

  const scrollNotePane = (target) => {
    const container =
      document.getElementById("notes-scroll-container") ??
      document.scrollingElement;
    if (!container) return;
    container.scrollTo({
      top: target === "top" ? 0 : container.scrollHeight,
      behavior: "smooth",
    });
  };

  const runCommand = ({ cmd, arg, custom }) => {
    if (!ref.current) return;
    ref.current.focus();

    if (custom === "link") {
      const url = window.prompt("Enter URL");
      if (url) document.execCommand("createLink", false, url);
    } else if (custom === "checklist") {
      document.execCommand("insertText", false, "☐ ");
    } else if (cmd) {
      document.execCommand(cmd, false, arg ?? null);
    }
    emitChange();
  };

  const onKeyDown = (e) => {
    const mod = e.metaKey || e.ctrlKey;

    // ── Detect if caret is inside a blockquote/pre and Enter pressed twice ──
    if (e.key === "Enter" && !e.shiftKey && !mod) {
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0) {
        let node = sel.getRangeAt(0).startContainer;
        if (node.nodeType === 3) node = node.parentNode;

        // Find the nearest block-level ancestor
        let block = node;
        while (block && block !== ref.current) {
          const tag = block.tagName?.toLowerCase();
          if (tag === "blockquote" || tag === "pre") break;
          block = block.parentNode;
        }

        // If we're inside one, check whether the current block is empty
        if (block && block !== ref.current) {
          const text = (block.textContent ?? "").trim();
          if (!text || text === "\n") {
            e.preventDefault();
            // Exit: replace block with a paragraph
            const p = document.createElement("p");
            p.innerHTML = "<br>";
            block.parentNode.replaceChild(p, block);
            const range = document.createRange();
            range.setStart(p, 0);
            range.collapse(true);
            const sel2 = window.getSelection();
            sel2.removeAllRanges();
            sel2.addRange(range);
            emitChange();
            return;
          }
        }
      }
    }

    // ── Modifier shortcuts ──
    if (!mod) return;
    const key = e.key.toLowerCase();
    const map = {
      b: { cmd: "bold" },
      i: { cmd: "italic" },
      u: { cmd: "underline" },
      1: { cmd: "formatBlock", arg: "H1" },
      2: { cmd: "formatBlock", arg: "H2" },
      3: { cmd: "formatBlock", arg: "H3" },
      0: { cmd: "formatBlock", arg: "P" },
      // Shift+Cmd+7 → quote, Shift+Cmd+8 → code (convenience)
      "&": { cmd: "formatBlock", arg: "BLOCKQUOTE" },
      "*": { cmd: "formatBlock", arg: "PRE" },
    };
    if (map[key]) {
      e.preventDefault();
      runCommand(map[key]);
    }
  };

  const onPaste = (e) => {
    e.preventDefault();
    const text = e.clipboardData.getData("text/plain");
    document.execCommand("insertText", false, text);
    emitChange();
  };

  return (
    <div className="space-y-2">
      {/* Pinned formatting bar below the page action bar */}
      <div className="sticky top-[56px] z-10 border-b border-border/60 bg-background/95 py-2 backdrop-blur">
        <div className="flex items-center justify-between">
          <span className="text-xs text-muted-foreground">Formatting</span>
          <button
            type="button"
            onClick={() => setShowToolbar((s) => !s)}
            className="text-xs text-primary hover:underline"
          >
            {showToolbar ? "Hide" : "Show"} toolbar
          </button>
        </div>

        {showToolbar && (
          <div className="mt-2">
            <EditorToolbar onCommand={runCommand} />
          </div>
        )}
      </div>

      <div
        ref={ref}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        onInput={emitChange}
        onBlur={emitChange}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        data-placeholder="Start writing…"
        className={cn(
          "min-h-[calc(100vh-320px)] w-full rounded-2xl border border-border/60 bg-background p-8 text-base leading-relaxed outline-none",
          "[&_h1]:my-3 [&_h1]:text-2xl [&_h1]:font-bold",
          "[&_h2]:my-2 [&_h2]:text-xl [&_h2]:font-semibold",
          "[&_h3]:my-2 [&_h3]:text-lg [&_h3]:font-semibold",
          "[&_p]:my-2",
          "[&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-6",
          "[&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-6",
          "[&_li]:my-1",
          "[&_blockquote]:my-2 [&_blockquote]:border-l-4 [&_blockquote]:border-border [&_blockquote]:pl-4 [&_blockquote]:italic [&_blockquote]:text-muted-foreground",
          "[&_pre]:my-2 [&_pre]:overflow-x-auto [&_pre]:rounded [&_pre]:bg-muted [&_pre]:p-3 [&_pre]:font-mono [&_pre]:text-xs",
          "[&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-xs",
          "[&_a]:text-primary [&_a]:underline",
          "empty:before:content-[attr(data-placeholder)] empty:before:text-muted-foreground"
        )}
      />

      {/* Jump to top / Jump to bottom buttons */}
      <div className="fixed bottom-6 right-6 z-20 flex flex-col gap-2">
        <button
          type="button"
          onClick={() => scrollNotePane("top")}
          className="grid h-9 w-9 place-items-center rounded-full border border-border/70 bg-background/95 text-foreground shadow-md backdrop-blur transition hover:bg-accent"
          aria-label="Jump to top"
          title="Jump to top"
        >
          <ArrowUp className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => scrollNotePane("bottom")}
          className="grid h-9 w-9 place-items-center rounded-full border border-border/70 bg-background/95 text-foreground shadow-md backdrop-blur transition hover:bg-accent"
          aria-label="Jump to bottom"
          title="Jump to bottom"
        >
          <ArrowDown className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}