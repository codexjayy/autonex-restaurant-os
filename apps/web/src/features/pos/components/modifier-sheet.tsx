import * as React from 'react';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetFooter,
  Button,
  Badge,
} from '@autonex/ui';
import { PosCartItem, PosModifier } from '../types/pos.types';

export interface ModifierSheetProps {
  item: PosCartItem | null;
  onClose: () => void;
  onSave: (cartItemId: string, modifiers: PosModifier[], instructions?: string) => void;
}

const COMMON_PREP_TAGS = [
  'Less Spicy',
  'Extra Spicy',
  'Jain (No Onion/Garlic)',
  'No Onion',
  'No Garlic',
  'Extra Crispy',
  'Less Oil',
  'No Sugar',
  'Pack Separately',
];

export function ModifierSheet({ item, onClose, onSave }: ModifierSheetProps) {
  const [instructions, setInstructions] = React.useState('');
  const [selectedModifiers] = React.useState<PosModifier[]>([]);

  React.useEffect(() => {
    if (item) {
      setInstructions(item.cookingInstructions ?? '');
    }
  }, [item]);

  if (!item) return null;

  const toggleTag = (tag: string) => {
    if (instructions.includes(tag)) {
      setInstructions((prev) =>
        prev
          .split(',')
          .map((s) => s.trim())
          .filter((s) => s !== tag)
          .join(', '),
      );
    } else {
      setInstructions((prev) => (prev ? `${prev}, ${tag}` : tag));
    }
  };

  const handleSave = () => {
    onSave(item.cartItemId, selectedModifiers, instructions.trim() || undefined);
    onClose();
  };

  return (
    <Sheet open={Boolean(item)} onOpenChange={(open) => !open && onClose()} side="bottom">
      <SheetHeader>
        <div className="flex items-center justify-between">
          <SheetTitle className="text-base font-bold">
            Cooking Notes & Modifiers: {item.name}
          </SheetTitle>
          <Badge variant="outline">{item.dietaryType}</Badge>
        </div>
      </SheetHeader>

      <SheetContent className="space-y-4">
        <div>
          <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider block mb-2">
            Quick Kitchen Instructions
          </label>
          <div className="flex flex-wrap gap-2">
            {COMMON_PREP_TAGS.map((tag) => {
              const active = instructions.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => toggleTag(tag)}
                  className={`px-3 py-2 rounded-xl text-xs font-bold border transition-all ${
                    active
                      ? 'border-primary bg-primary text-primary-foreground shadow-xs'
                      : 'border-border bg-card text-foreground hover:bg-muted'
                  }`}
                >
                  {tag}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider block mb-1">
            Custom Cooking Note / Allergy Warning
          </label>
          <textarea
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            placeholder="e.g. Severe peanut allergy, serve starter first..."
            rows={2}
            className="w-full rounded-xl border border-border bg-background p-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary shadow-xs"
          />
        </div>
      </SheetContent>

      <SheetFooter>
        <Button variant="outline" onClick={onClose} className="h-11 font-bold">
          Cancel
        </Button>
        <Button onClick={handleSave} className="h-11 font-bold bg-primary text-primary-foreground">
          Apply to Item
        </Button>
      </SheetFooter>
    </Sheet>
  );
}
