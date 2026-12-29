import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export interface MenuGuideGroup {
  title: string;
  items: { label: string; help: string; onOpen: () => void }[];
}

export function MenuGuideDialog({
  open,
  onOpenChange,
  groups,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  groups: MenuGuideGroup[];
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>What each menu does</DialogTitle>
          <DialogDescription>
            TRUSTGRID.AI keeps track of the vehicles, visitors and cameras at all your sites in one
            place. Choose a menu to open it.
          </DialogDescription>
        </DialogHeader>
        {groups.map((group) => (
          <section key={group.title} aria-label={group.title}>
            <h3 className="text-sm font-semibold text-primary">{group.title}</h3>
            <ul className="mt-1 divide-y divide-border">
              {group.items.map((item) => (
                <li key={item.label}>
                  <button
                    type="button"
                    className="grid w-full gap-0.5 rounded-md px-2 py-2 text-left text-sm hover:bg-accent sm:grid-cols-[12rem_1fr] sm:gap-4"
                    onClick={() => {
                      onOpenChange(false);
                      item.onOpen();
                    }}
                  >
                    <span className="font-medium">{item.label}</span>
                    <span className="text-muted-foreground">{item.help}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </DialogContent>
    </Dialog>
  );
}
