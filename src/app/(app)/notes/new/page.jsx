// src/app/(app)/notes/new/page.jsx
"use client";

import { useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { ArrowDown, ArrowUp } from "lucide-react";
import NoteEditor from "@/modules/notes/components/NoteEditor";
import {
  emptyDoc,
  editorToPlainText,
  isEditorEmpty,
  resolveTitle,
} from "@/modules/notes/lib/editor";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export default function NewNotePage() {
  return (
    <Suspense
      fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}
    >
      <NewNoteForm />
    </Suspense>
  );
}

function NewNoteForm() {
  const router = useRouter();
  const params = useSearchParams();
  const folderId = params.get("folder");

  const [title, setTitle] = useState("");
  const [content, setContent] = useState(emptyDoc());
  const [saving, setSaving] = useState(false);

  const empty = isEditorEmpty(content?.html);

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

  const save = async () => {
    if (empty) {
      toast.error("Can't save an empty note — write something first");
      return;
    }
    setSaving(true);
    const finalTitle = resolveTitle(title, content.html) || "Untitled";

    const res = await fetch("/api/notes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: finalTitle,
        content,
        plainText: content.plainText ?? editorToPlainText(content.html),
        folderId: folderId || null,
      }),
    });
    setSaving(false);

    if (res.ok) {
      const note = await res.json();
      toast.success(`Note "${finalTitle}" created`);
      router.replace(`/notes/${note.id}`);
    } else {
      toast.error("Failed to create note");
    }
  };

  return (
    <div className="mx-auto w-full max-w-[1100px] px-4 pb-8 md:px-6">
      {/* Sticky header + action bar directly below TopNav */}
      <div className="sticky top-0 z-20 -mx-4 border-b border-border/60 bg-background/95 px-4 py-3 backdrop-blur md:-mx-6 md:px-6">
        {folderId && (
          <div className="mb-1.5 text-xs text-muted-foreground">
            <Link href="/notes" className="hover:text-foreground">
              Notes
            </Link>
            <span className="mx-1">›</span>
            <span className="text-foreground">New note</span>
          </div>
        )}

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => router.push("/notes")}
            >
              ← Back
            </Button>
            <h1 className="text-xl font-bold">New note</h1>
          </div>

          <Button onClick={save} disabled={saving || empty} size="sm">
            {saving ? "Saving…" : "Save"}
          </Button>
        </div>
      </div>

      <div className="mt-6 space-y-4">
        <Input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Title (or leave blank to use first line)"
          className="text-lg font-semibold"
        />

        <div className="pb-16">
          <NoteEditor initialHtml="" onChange={(next) => setContent(next)} />
        </div>
      </div>

      {/* Floating jump-to-top / jump-to-bottom buttons */}
      <div className="fixed bottom-6 right-6 z-20 flex flex-col gap-2">
        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={() => scrollNotePane("top")}
          className="h-9 w-9 rounded-full border-border/70 bg-background/95 shadow-md backdrop-blur hover:bg-accent"
          aria-label="Jump to top"
          title="Jump to top"
        >
          <ArrowUp className="h-4 w-4" />
        </Button>
        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={() => scrollNotePane("bottom")}
          className="h-9 w-9 rounded-full border-border/70 bg-background/95 shadow-md backdrop-blur hover:bg-accent"
          aria-label="Jump to bottom"
          title="Jump to bottom"
        >
          <ArrowDown className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}