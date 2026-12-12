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
  Select,
} from '@autonex/ui';
import { DietaryType, KitchenStation, SelectionType, TaxMode } from '@autonex/shared';
import { ImagePlus, Plus, Trash2, UploadCloud, X } from 'lucide-react';
import {
  buildHalfFullVariantGroup,
  validateMenuImageFile,
  validateMenuItemFormInput,
  type CreateMenuItemPayload,
  type MenuCategoryItem,
  type MenuItemView,
  type ModifierGroupPayload,
  type ModifierOptionPayload,
  type UpdateMenuItemPayload,
} from '../types/menu.types';

export interface MenuItemDialogProps {
  open: boolean;
  item: MenuItemView | null;
  categories: MenuCategoryItem[];
  defaultCategoryId?: string;
  saving?: boolean;
  onClose: () => void;
  onUploadImage: (file: File) => Promise<{ imageUrl: string; sizeBytes: number }>;
  onSave: (
    payload: CreateMenuItemPayload | UpdateMenuItemPayload,
    itemId?: string,
  ) => Promise<void>;
}

export function MenuItemDialog({
  open,
  item,
  categories,
  defaultCategoryId,
  saving = false,
  onClose,
  onUploadImage,
  onSave,
}: MenuItemDialogProps) {
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const [name, setName] = React.useState('');
  const [priceRupees, setPriceRupees] = React.useState('250');
  const [categoryId, setCategoryId] = React.useState('');
  const [dietaryType, setDietaryType] = React.useState<DietaryType>(DietaryType.VEG);
  const [kitchenStation, setKitchenStation] = React.useState<KitchenStation>(
    KitchenStation.MAIN_KITCHEN,
  );
  const [description, setDescription] = React.useState('');
  const [prepTimeMinutes, setPrepTimeMinutes] = React.useState('');
  const [gstRatePercent, setGstRatePercent] = React.useState('');
  const [taxMode, setTaxMode] = React.useState<TaxMode | ''>('');
  const [inStock, setInStock] = React.useState(true);
  const [isActive, setIsActive] = React.useState(true);
  const [imageUrl, setImageUrl] = React.useState('');
  const [uploadingImage, setUploadingImage] = React.useState(false);
  const [uploadNotice, setUploadNotice] = React.useState<string | null>(null);
  const [modifierGroups, setModifierGroups] = React.useState<ModifierGroupPayload[]>([]);
  const [formError, setFormError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setFormError(null);
    setUploadNotice(null);

    if (item) {
      setName(item.name);
      setPriceRupees((item.basePricePaise / 100).toString());
      setCategoryId(item.categoryId);
      setDietaryType(item.dietaryType);
      setKitchenStation(item.kitchenStation ?? KitchenStation.MAIN_KITCHEN);
      setDescription(item.description ?? '');
      setPrepTimeMinutes(item.prepTimeMinutes ? String(item.prepTimeMinutes) : '');
      setGstRatePercent(item.gstRateBps !== null ? String(item.gstRateBps / 100) : '');
      setTaxMode(item.taxMode ?? '');
      setInStock(item.inStock);
      setIsActive(item.isActive);
      setImageUrl(item.imageUrl ?? '');
      setModifierGroups(
        (item.modifierGroups ?? []).map((g) => ({
          id: g.id,
          name: g.name,
          selectionType: g.selectionType,
          isRequired: g.isRequired,
          minSelect: g.minSelect,
          maxSelect: g.maxSelect,
          sortOrder: g.sortOrder,
          options: g.options.map((o) => ({
            id: o.id,
            name: o.name,
            priceDeltaPaise: o.priceDeltaPaise,
            inStock: o.inStock,
            isDefault: o.isDefault,
            sortOrder: o.sortOrder,
          })),
        })),
      );
    } else {
      setName('');
      setPriceRupees('250');
      setCategoryId(defaultCategoryId || categories[0]?.id || '');
      setDietaryType(DietaryType.VEG);
      setKitchenStation(KitchenStation.MAIN_KITCHEN);
      setDescription('');
      setPrepTimeMinutes('');
      setGstRatePercent('');
      setTaxMode('');
      setInStock(true);
      setIsActive(true);
      setImageUrl('');
      setModifierGroups([]);
    }
  }, [open, item, categories, defaultCategoryId]);

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError(null);
    setUploadNotice(null);

    const validationError = validateMenuImageFile(file);
    if (validationError) {
      setFormError(validationError);
      e.target.value = '';
      return;
    }

    setUploadingImage(true);
    try {
      const uploaded = await onUploadImage(file);
      setImageUrl(uploaded.imageUrl);
      const kb = Math.max(1, Math.round(uploaded.sizeBytes / 1024));
      setUploadNotice(`Optimized as WebP (${kb} KB).`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setUploadingImage(false);
      e.target.value = '';
    }
  };

  const handleAddHalfFullPreset = () => {
    const basePaise = Math.round((Number(priceRupees) || 0) * 100);
    setModifierGroups((prev) => [...prev, buildHalfFullVariantGroup(basePaise)]);
  };

  const handleAddModifierGroup = () => {
    setModifierGroups((prev) => [
      ...prev,
      {
        name: 'Add-ons',
        selectionType: SelectionType.MULTI,
        isRequired: false,
        minSelect: 0,
        maxSelect: 1,
        sortOrder: prev.length,
        options: [
          {
            name: 'Extra Cheese',
            priceDeltaPaise: 4000,
            inStock: true,
            isDefault: false,
            sortOrder: 0,
          },
        ],
      },
    ]);
  };

  const updateGroup = (idx: number, patch: Partial<ModifierGroupPayload>) => {
    setModifierGroups((prev) =>
      prev.map((g, i) => {
        if (i !== idx) return g;
        const next = { ...g, ...patch };
        if (next.selectionType === SelectionType.SINGLE) {
          next.maxSelect = 1;
          next.minSelect = next.isRequired ? 1 : 0;
        }
        return next;
      }),
    );
  };

  const removeGroup = (idx: number) => {
    setModifierGroups((prev) => prev.filter((_, i) => i !== idx));
  };

  const addOption = (groupIdx: number) => {
    setModifierGroups((prev) =>
      prev.map((g, i) => {
        if (i !== groupIdx) return g;
        const nextOpts: ModifierOptionPayload[] = [
          ...g.options,
          {
            name: '',
            priceDeltaPaise: 0,
            inStock: true,
            isDefault: false,
            sortOrder: g.options.length,
          },
        ];
        return {
          ...g,
          maxSelect: g.selectionType === SelectionType.MULTI ? Math.max(g.maxSelect ?? 1, 1) : 1,
          options: nextOpts,
        };
      }),
    );
  };

  const updateOption = (
    groupIdx: number,
    optIdx: number,
    patch: Partial<ModifierOptionPayload>,
  ) => {
    setModifierGroups((prev) =>
      prev.map((g, i) =>
        i !== groupIdx
          ? g
          : {
              ...g,
              options: g.options.map((o, j) => (j === optIdx ? { ...o, ...patch } : o)),
            },
      ),
    );
  };

  const removeOption = (groupIdx: number, optIdx: number) => {
    setModifierGroups((prev) =>
      prev.map((g, i) =>
        i !== groupIdx ? g : { ...g, options: g.options.filter((_, j) => j !== optIdx) },
      ),
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const validationError = validateMenuItemFormInput({
      name,
      categoryId,
      priceRupees,
      dietaryType,
      kitchenStation,
      modifierGroups,
      taxMode,
      gstRatePercent,
    });
    if (validationError) {
      setFormError(validationError);
      return;
    }

    const basePricePaise = Math.round(Number(priceRupees) * 100);
    const parsedPrep = prepTimeMinutes.trim() ? Number(prepTimeMinutes) : null;
    const parsedGstBps = gstRatePercent.trim() ? Math.round(Number(gstRatePercent) * 100) : null;

    const normalizedGroups: ModifierGroupPayload[] = modifierGroups.map((g, gIdx) => ({
      ...(g.id ? { id: g.id } : {}),
      name: g.name.trim(),
      selectionType: g.selectionType,
      isRequired: Boolean(g.isRequired),
      minSelect:
        g.selectionType === SelectionType.SINGLE ? (g.isRequired ? 1 : 0) : (g.minSelect ?? 0),
      maxSelect:
        g.selectionType === SelectionType.SINGLE
          ? 1
          : Math.min(g.options.length, Math.max(1, g.maxSelect ?? g.options.length)),
      sortOrder: gIdx,
      options: g.options.map((o, oIdx) => ({
        ...(o.id ? { id: o.id } : {}),
        name: o.name.trim(),
        priceDeltaPaise: Math.round(o.priceDeltaPaise),
        inStock: o.inStock ?? true,
        isDefault: Boolean(o.isDefault),
        sortOrder: oIdx,
      })),
    }));

    const payload: CreateMenuItemPayload | UpdateMenuItemPayload = {
      categoryId,
      name: name.trim(),
      description: description.trim() || undefined,
      dietaryType,
      kitchenStation,
      basePricePaise,
      prepTimeMinutes: parsedPrep,
      gstRateBps: parsedGstBps,
      taxMode: taxMode ? taxMode : null,
      imageUrl: imageUrl.trim() ? imageUrl.trim() : null,
      inStock,
      isActive,
      modifierGroups: normalizedGroups,
    };

    try {
      await onSave(payload, item?.id);
      onClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save dish.');
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent onClose={onClose} className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{item ? 'Edit Dish' : 'Add New Dish'}</DialogTitle>
        </DialogHeader>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {formError && (
            <Alert variant="destructive" data-testid="dish-form-error">
              <AlertDescription>{formError}</AlertDescription>
            </Alert>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="dish-name-input">Dish Name</Label>
              <Input
                id="dish-name-input"
                data-testid="dish-name-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Paneer Butter Masala"
                maxLength={120}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="dish-price-input">Base Price (₹)</Label>
              <Input
                id="dish-price-input"
                data-testid="dish-price-input"
                type="number"
                step="0.5"
                min="0"
                value={priceRupees}
                onChange={(e) => setPriceRupees(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="dish-category-select">Category</Label>
              <Select
                id="dish-category-select"
                data-testid="dish-category-select"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="dish-dietary-select">Dietary Classification</Label>
              <Select
                id="dish-dietary-select"
                data-testid="dish-dietary-select"
                value={dietaryType}
                onChange={(e) => setDietaryType(e.target.value as DietaryType)}
              >
                <option value={DietaryType.VEG}>Veg (Vegetarian)</option>
                <option value={DietaryType.NON_VEG}>Non-Veg</option>
                <option value={DietaryType.EGG}>Egg</option>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="dish-station-select">Kitchen Station</Label>
              <Select
                id="dish-station-select"
                data-testid="dish-station-select"
                value={kitchenStation}
                onChange={(e) => setKitchenStation(e.target.value as KitchenStation)}
              >
                <option value={KitchenStation.MAIN_KITCHEN}>Main Kitchen</option>
                <option value={KitchenStation.BAR}>Bar</option>
                <option value={KitchenStation.BAKERY}>Bakery</option>
                <option value={KitchenStation.DESSERTS}>Desserts</option>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="dish-description-input">Description / Prep Note</Label>
            <textarea
              id="dish-description-input"
              data-testid="dish-description-input"
              rows={2}
              maxLength={280}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Cottage cheese simmered in tomato butter gravy"
              className="w-full rounded-xl border border-border bg-background p-2.5 text-sm text-foreground outline-none focus:ring-2 focus:ring-primary"
            />
          </div>

          {/* Image Upload (Server-side WebP Pipeline) */}
          <div className="space-y-2 rounded-xl border border-border bg-secondary/20 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold uppercase text-foreground">Dish Image (WebP)</p>
                <p className="text-[11px] text-muted-foreground">
                  JPEG, PNG, or WebP up to 5 MB. Automatically compressed for fast 4G QR menus.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  data-testid="dish-image-file-input"
                  onChange={(e) => void handleFileSelected(e)}
                  className="hidden"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={uploadingImage}
                  data-testid="dish-image-upload-btn"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <UploadCloud className="mr-1.5 h-3.5 w-3.5" />
                  {uploadingImage ? 'Uploading & Optimizing...' : 'Upload Image'}
                </Button>
                {imageUrl && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setImageUrl('');
                      setUploadNotice(null);
                    }}
                  >
                    <X className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
            </div>

            {imageUrl ? (
              <div className="flex items-center gap-3 pt-1">
                <img
                  src={imageUrl}
                  alt={name || 'Dish preview'}
                  data-testid="dish-image-preview"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }}
                  className="h-14 w-14 rounded-lg border border-border object-cover"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium text-foreground">{imageUrl}</p>
                  {uploadNotice && <p className="text-[11px] text-emerald-700">{uploadNotice}</p>}
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-xs text-muted-foreground pt-1">
                <ImagePlus className="h-4 w-4" />
                <span>No image attached yet.</span>
              </div>
            )}
          </div>

          {/* Half/Full Variants & Modifiers */}
          <div className="space-y-3 rounded-xl border border-border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold uppercase text-foreground">
                  Variants & Modifiers (Half / Full / Add-ons)
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Price delta (₹) adjusts the base price (use negative values for Half portions).
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  data-testid="add-half-full-btn"
                  onClick={handleAddHalfFullPreset}
                >
                  <Plus className="mr-1 h-3.5 w-3.5" />
                  Half / Full Preset
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  data-testid="add-modifier-group-btn"
                  onClick={handleAddModifierGroup}
                >
                  <Plus className="mr-1 h-3.5 w-3.5" />
                  Modifier Group
                </Button>
              </div>
            </div>

            {modifierGroups.map((group, gIdx) => (
              <div
                key={gIdx}
                data-testid={`modifier-group-${gIdx}`}
                className="space-y-2 rounded-lg border border-border bg-secondary/15 p-3"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    value={group.name}
                    onChange={(e) => updateGroup(gIdx, { name: e.target.value })}
                    placeholder="Group name (e.g. Portion Size)"
                    className="h-9 flex-1 min-w-[160px]"
                    data-testid={`modifier-group-name-${gIdx}`}
                  />
                  <Select
                    value={group.selectionType}
                    onChange={(e) =>
                      updateGroup(gIdx, { selectionType: e.target.value as SelectionType })
                    }
                    className="h-9 w-32"
                  >
                    <option value={SelectionType.SINGLE}>Single Choice</option>
                    <option value={SelectionType.MULTI}>Multi Choice</option>
                  </Select>
                  <label className="flex items-center gap-1.5 text-xs font-medium px-2">
                    <input
                      type="checkbox"
                      checked={Boolean(group.isRequired)}
                      onChange={(e) => updateGroup(gIdx, { isRequired: e.target.checked })}
                      className="accent-primary"
                    />
                    Required
                  </label>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => removeGroup(gIdx)}
                    className="h-8 w-8 p-0 text-destructive"
                    title="Remove group"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>

                <div className="space-y-1.5">
                  {group.options.map((opt, oIdx) => (
                    <div key={oIdx} className="grid grid-cols-12 items-center gap-2">
                      <Input
                        value={opt.name}
                        onChange={(e) => updateOption(gIdx, oIdx, { name: e.target.value })}
                        placeholder="Option (e.g. Half)"
                        className="col-span-5 h-8 text-xs"
                        data-testid={`modifier-option-name-${gIdx}-${oIdx}`}
                      />
                      <Input
                        type="number"
                        step="1"
                        value={String(opt.priceDeltaPaise / 100)}
                        onChange={(e) =>
                          updateOption(gIdx, oIdx, {
                            priceDeltaPaise: Math.round((Number(e.target.value) || 0) * 100),
                          })
                        }
                        placeholder="Δ ₹"
                        className="col-span-3 h-8 text-xs"
                        data-testid={`modifier-option-delta-${gIdx}-${oIdx}`}
                      />
                      <label className="col-span-3 flex items-center gap-1 text-[11px]">
                        <input
                          type="checkbox"
                          checked={opt.inStock ?? true}
                          onChange={(e) => updateOption(gIdx, oIdx, { inStock: e.target.checked })}
                          className="accent-primary"
                        />
                        In Stock
                      </label>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => removeOption(gIdx, oIdx)}
                        disabled={group.options.length <= 1}
                        className="col-span-1 h-8 p-0 text-muted-foreground hover:text-destructive"
                      >
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ))}
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => addOption(gIdx)}
                    className="h-7 px-2 text-xs text-primary"
                  >
                    + Add Option
                  </Button>
                </div>
              </div>
            ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="dish-prep-input">Prep Time (min)</Label>
              <Input
                id="dish-prep-input"
                type="number"
                min={1}
                max={240}
                value={prepTimeMinutes}
                onChange={(e) => setPrepTimeMinutes(e.target.value)}
                placeholder="Optional"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dish-gst-input">GST Override (%)</Label>
              <Input
                id="dish-gst-input"
                type="number"
                step="0.5"
                min={0}
                max={28}
                value={gstRatePercent}
                onChange={(e) => setGstRatePercent(e.target.value)}
                placeholder="Outlet default"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dish-taxmode-select">Tax Mode</Label>
              <Select
                id="dish-taxmode-select"
                value={taxMode}
                onChange={(e) => setTaxMode(e.target.value as TaxMode | '')}
              >
                <option value="">Outlet Default</option>
                <option value={TaxMode.EXCLUSIVE}>Exclusive</option>
                <option value={TaxMode.INCLUSIVE}>Inclusive</option>
                <option value={TaxMode.NONE}>None</option>
              </Select>
            </div>
          </div>

          <div className="flex flex-wrap gap-4 pt-1">
            <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={inStock}
                onChange={(e) => setInStock(e.target.checked)}
                className="h-4 w-4 accent-primary"
              />
              In Stock (Available for ordering)
            </label>
            <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-4 w-4 accent-primary"
              />
              Visible on Active Menu
            </label>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button
              type="submit"
              data-testid="save-dish-btn"
              disabled={saving || uploadingImage}
              className="font-bold"
            >
              {saving ? 'Saving...' : item ? 'Update Dish' : 'Save Dish'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
