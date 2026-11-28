'use client';

import * as React from 'react';
import {
  Alert,
  AlertDescription,
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
} from '@autonex/ui';
import type {
  CreateCategoryPayload,
  MenuCategoryItem,
  UpdateCategoryPayload,
} from '../types/menu.types';

export interface CategoryDialogProps {
  open: boolean;
  category: MenuCategoryItem | null;
  nextSortOrder: number;
  saving?: boolean;
  onClose: () => void;
  onSave: (
    payload: CreateCategoryPayload | UpdateCategoryPayload,
    categoryId?: string,
  ) => Promise<void>;
}

export function CategoryDialog({
  open,
  category,
  nextSortOrder,
  saving = false,
  onClose,
  onSave,
}: CategoryDialogProps) {
  const [name, setName] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [sortOrder, setSortOrder] = React.useState('0');
  const [isActive, setIsActive] = React.useState(true);
  const [formError, setFormError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setFormError(null);
    if (category) {
      setName(category.name);
      setDescription(category.description ?? '');
      setSortOrder(String(category.sortOrder ?? 0));
      setIsActive(category.isActive);
    } else {
      setName('');
      setDescription('');
      setSortOrder(String(nextSortOrder));
      setIsActive(true);
    }
  }, [open, category, nextSortOrder]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedName = name.trim();
    if (trimmedName.length < 1 || trimmedName.length > 80) {
      setFormError('Category name must be between 1 and 80 characters.');
      return;
    }

    const parsedOrder = Number(sortOrder);
    if (!Number.isInteger(parsedOrder) || parsedOrder < 0 || parsedOrder > 10000) {
      setFormError('Sort order must be an integer between 0 and 10000.');
      return;
    }

    try {
      await onSave(
        {
          name: trimmedName,
          description: description.trim() || undefined,
          sortOrder: parsedOrder,
          isActive,
        },
        category?.id,
      );
      onClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save category.');
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent onClose={onClose} className="max-w-md">
        <DialogHeader>
          <DialogTitle>{category ? 'Edit Category' : 'Add Category'}</DialogTitle>
        </DialogHeader>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {formError && (
            <Alert variant="destructive" data-testid="category-form-error">
              <AlertDescription>{formError}</AlertDescription>
            </Alert>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="category-name-input">Category Name</Label>
            <Input
              id="category-name-input"
              data-testid="category-name-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Starters, Main Course, Breads"
              maxLength={80}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="category-description-input">Description (optional)</Label>
            <Input
              id="category-description-input"
              data-testid="category-description-input"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short description shown on menu"
              maxLength={200}
            />
          </div>

          <div className="grid grid-cols-2 gap-3 items-end">
            <div className="space-y-1.5">
              <Label htmlFor="category-sort-input">Display Order</Label>
              <Input
                id="category-sort-input"
                type="number"
                min={0}
                max={10000}
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value)}
              />
            </div>

            <label className="flex items-center gap-2 h-11 px-3 rounded-xl border border-border bg-card text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-4 w-4 accent-primary"
              />
              Visible on Menu
            </label>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button
              type="submit"
              data-testid="save-category-btn"
              disabled={saving}
              className="font-bold"
            >
              {saving ? 'Saving...' : category ? 'Update Category' : 'Create Category'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
