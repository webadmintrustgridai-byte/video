import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { equipmentInside, type EquipmentItem } from "@/lib/anpr/visit-extra";
import type { VisitorRecord } from "@/lib/anpr/visitor-engine";

import { itemText } from "./visit-details-dialog";

type Answer = "returned" | "missing";

/** Before someone with equipment leaves, the guard looks at each item. */
export function CheckOutDialog({
  visitor,
  onClose,
  onDone,
}: {
  visitor: VisitorRecord | null;
  onClose: () => void;
  /** Saves the answers and checks the person out. True when it was saved. */
  onDone: (visitor: VisitorRecord, answers: Record<string, Answer>) => Promise<boolean>;
}) {
  return (
    <Dialog open={visitor !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Check the equipment</DialogTitle>
          <DialogDescription>{visitor?.name} brought these in.</DialogDescription>
        </DialogHeader>
        {visitor && (
          <Items
            key={visitor.id}
            items={equipmentInside(visitor)}
            onDone={async (answers) => (await onDone(visitor, answers)) && onClose()}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function Items({
  items,
  onDone,
}: {
  items: EquipmentItem[];
  onDone: (answers: Record<string, Answer>) => Promise<unknown>;
}) {
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const [isSaving, setIsSaving] = useState(false);
  const missing = Object.values(answers).filter((a) => a === "missing").length;
  return (
    <div className="space-y-4 text-sm">
      <ul className="space-y-3">
        {items.map((e) => (
          <li key={e.id} className="space-y-1.5">
            <p className="font-medium">{itemText(e)}</p>
            <div role="group" aria-label={itemText(e)} className="grid grid-cols-2 gap-2">
              {(["returned", "missing"] as const).map((answer) => (
                <Button
                  key={answer}
                  type="button"
                  variant={answers[e.id] === answer ? "default" : "outline"}
                  aria-pressed={answers[e.id] === answer}
                  className="h-11"
                  onClick={() => setAnswers({ ...answers, [e.id]: answer })}
                >
                  {answer === "returned" ? "They have it" : "Missing"}
                </Button>
              ))}
            </div>
          </li>
        ))}
      </ul>
      {missing > 0 && (
        <p role="note" className="text-orange-700 dark:text-orange-300">
          {missing === 1 ? "One item" : `${missing} items`} will be shown as missing under
          Equipment.
        </p>
      )}
      <Button
        type="button"
        className="h-11 w-full"
        disabled={isSaving || items.some((e) => !answers[e.id])}
        onClick={() => {
          setIsSaving(true);
          void onDone(answers).finally(() => setIsSaving(false));
        }}
      >
        Check out
      </Button>
    </div>
  );
}
