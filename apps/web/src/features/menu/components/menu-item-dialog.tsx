import * as React from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  Button,
} from '@autonex/ui';
import { MenuItemData } from '../types/menu.types';
import { KitchenStation } from '@autonex/shared';

export interface MenuItemDialogProps {
  open: boolean;
  item: MenuItemData | null;
  categories: { id: string; name: string }[];
  onClose: () => void;
  onSave: (item: Partial<MenuItemData>) => void;
}

export function MenuItemDialog({ open, item, categories, onClose, onSave }: MenuItemDialogProps) {
  const [name, setName] = React.useState('');
  const [priceRupees, setPriceRupees] = React.useState('');
  const [categoryId, setCategoryId] = React.useState('');
  const [dietaryType, setDietaryType] = React.useState<'VEG' | 'NON_VEG' | 'EGG'>('VEG');
  const [station, setStation] = React.useState<KitchenStation>(KitchenStation.MAIN_KITCHEN);
  const [description, setDescription] = React.useState('');

  React.useEffect(() => {
    if (item) {
      setName(item.name);
      setPriceRupees((item.pricePaise / 100).toString());
      setCategoryId(item.categoryId);
      setDietaryType(item.dietaryType);
      setStation(item.station);
      setDescription(item.description ?? '');
    } else {
      setName('');
      setPriceRupees('250');
      setCategoryId(categories[0]?.id ?? '');
      setDietaryType('VEG');
      setStation(KitchenStation.MAIN_KITCHEN);
      setDescription('');
    }
  }, [item, categories, open]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      id: item?.id,
      name,
      pricePaise: Math.round((parseFloat(priceRupees) || 0) * 100),
      categoryId,
      dietaryType,
      station,
      description,
      isAvailable: item?.isAvailable ?? true,
    });
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent onClose={onClose} className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{item ? 'Edit Menu Item' : 'Add New Dish'}</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="text-xs font-bold text-muted-foreground uppercase block mb-1">
              Dish Name
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Paneer Butter Masala"
              className="w-full h-11 px-3.5 rounded-xl border border-border bg-background text-sm font-semibold text-foreground focus:ring-2 focus:ring-primary outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-muted-foreground uppercase block mb-1">
                Price (₹)
              </label>
              <input
                type="number"
                step="0.5"
                required
                value={priceRupees}
                onChange={(e) => setPriceRupees(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl border border-border bg-background text-sm font-semibold text-foreground focus:ring-2 focus:ring-primary outline-none"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-muted-foreground uppercase block mb-1">
                Category
              </label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full h-11 px-3 rounded-xl border border-border bg-background text-sm font-semibold text-foreground focus:ring-2 focus:ring-primary outline-none"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-muted-foreground uppercase block mb-1">
                Dietary Type
              </label>
              <select
                value={dietaryType}
                onChange={(e) => setDietaryType(e.target.value as 'VEG' | 'NON_VEG' | 'EGG')}
                className="w-full h-11 px-3 rounded-xl border border-border bg-background text-sm font-semibold text-foreground focus:ring-2 focus:ring-primary outline-none"
              >
                <option value="VEG">Vegetarian (Green)</option>
                <option value="NON_VEG">Non-Vegetarian (Red)</option>
                <option value="EGG">Egg (Amber)</option>
              </select>
            </div>

            <div>
              <label className="text-xs font-bold text-muted-foreground uppercase block mb-1">
                Kitchen Station
              </label>
              <select
                value={station}
                onChange={(e) => setStation(e.target.value as KitchenStation)}
                className="w-full h-11 px-3 rounded-xl border border-border bg-background text-sm font-semibold text-foreground focus:ring-2 focus:ring-primary outline-none"
              >
                <option value={KitchenStation.MAIN_KITCHEN}>Main Kitchen</option>
                <option value={KitchenStation.BAR}>Bar</option>
                <option value={KitchenStation.BAKERY}>Bakery</option>
                <option value={KitchenStation.DESSERTS}>Desserts</option>
              </select>
            </div>
          </div>

          <div>
            <label className="text-xs font-bold text-muted-foreground uppercase block mb-1">
              Description / Ingredients
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Cottage cheese simmered in rich tomato butter gravy with aromatic spices"
              className="w-full p-2.5 rounded-xl border border-border bg-background text-sm text-foreground focus:ring-2 focus:ring-primary outline-none"
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" className="bg-primary text-white font-bold">
              Save Dish
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
