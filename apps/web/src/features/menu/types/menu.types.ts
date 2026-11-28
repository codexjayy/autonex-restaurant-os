import { DietaryType, KitchenStation, SelectionType, TaxMode } from '@autonex/shared';
import type {
  CreateCategoryPayload,
  CreateMenuItemPayload,
  MenuCategoryDto,
  MenuItemDto,
  ModifierGroupDto,
  ModifierGroupPayload,
  ModifierOptionDto,
  ModifierOptionPayload,
  UpdateCategoryPayload,
  UpdateMenuItemPayload,
} from '@/lib/api-client';

export type {
  CreateCategoryPayload,
  CreateMenuItemPayload,
  MenuCategoryDto,
  MenuItemDto,
  ModifierGroupDto,
  ModifierGroupPayload,
  ModifierOptionDto,
  ModifierOptionPayload,
  UpdateCategoryPayload,
  UpdateMenuItemPayload,
};

export type MenuCategoryItem = MenuCategoryDto;

export interface MenuItemView extends MenuItemDto {
  categoryName: string;
}

export const ALLOWED_MENU_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const MAX_MENU_IMAGE_BYTES = 5 * 1024 * 1024;

export function validateMenuImageFile(file: File): string | null {
  if (!ALLOWED_MENU_IMAGE_TYPES.includes(file.type as (typeof ALLOWED_MENU_IMAGE_TYPES)[number])) {
    return 'Only JPEG, PNG, and WebP images are supported.';
  }
  if (file.size <= 0) {
    return 'Selected image file is empty.';
  }
  if (file.size > MAX_MENU_IMAGE_BYTES) {
    return 'Image size must not exceed 5 MB.';
  }
  return null;
}

export function buildHalfFullVariantGroup(basePricePaise: number): ModifierGroupPayload {
  const halfDelta = basePricePaise > 0 ? -Math.round(basePricePaise * 0.4) : 0;
  return {
    name: 'Portion Size',
    selectionType: SelectionType.SINGLE,
    isRequired: true,
    minSelect: 1,
    maxSelect: 1,
    sortOrder: 0,
    options: [
      {
        name: 'Half',
        priceDeltaPaise: halfDelta,
        inStock: true,
        isDefault: false,
        sortOrder: 0,
      },
      {
        name: 'Full',
        priceDeltaPaise: 0,
        inStock: true,
        isDefault: true,
        sortOrder: 1,
      },
    ],
  };
}

export function validateMenuItemFormInput(input: {
  name: string;
  categoryId: string;
  priceRupees: string;
  dietaryType: DietaryType;
  kitchenStation: KitchenStation;
  modifierGroups: ModifierGroupPayload[];
  taxMode: TaxMode | '';
  gstRatePercent: string;
}): string | null {
  if (input.name.trim().length < 1 || input.name.trim().length > 120) {
    return 'Dish name must be between 1 and 120 characters.';
  }
  if (!input.categoryId) {
    return 'Please select or create a category first.';
  }
  const priceNum = Number(input.priceRupees);
  if (!Number.isFinite(priceNum) || priceNum < 0 || priceNum > 100000) {
    return 'Enter a valid non-negative price in INR.';
  }
  const basePricePaise = Math.round(priceNum * 100);

  if (input.gstRatePercent.trim()) {
    const gst = Number(input.gstRatePercent);
    if (!Number.isFinite(gst) || gst < 0 || gst > 28) {
      return 'GST rate must be between 0% and 28%.';
    }
  }

  for (const group of input.modifierGroups) {
    if (!group.name.trim()) {
      return 'Every variant/modifier group must have a name.';
    }
    if (group.options.length === 0) {
      return `Group "${group.name}" must contain at least one option.`;
    }
    const minSelect = group.minSelect ?? (group.isRequired ? 1 : 0);
    const maxSelect =
      group.selectionType === SelectionType.SINGLE ? 1 : (group.maxSelect ?? group.options.length);
    if (minSelect > maxSelect || maxSelect > group.options.length) {
      return `Invalid min/max selection limits on "${group.name}".`;
    }
    for (const opt of group.options) {
      if (!opt.name.trim()) {
        return `Every option in "${group.name}" must have a name.`;
      }
      if (basePricePaise + opt.priceDeltaPaise < 0) {
        return `Option "${opt.name}" in "${group.name}" cannot reduce the item price below ₹0.`;
      }
    }
  }

  return null;
}
