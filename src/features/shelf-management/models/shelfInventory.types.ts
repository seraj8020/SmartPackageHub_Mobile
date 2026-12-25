export interface ShelfPackage {
  id: string;
  residentName: string;
  packageNumber: string;
  courier: string;
  receivedAt: string;
}

export interface ShelfInventoryItem {
  id: string;
  code: string;
  towerOrWing?: string;
  zone?: string;
  capacity: number;
  packageCount: number;
  isFull: boolean;
  isColdStorage: boolean;
  isReturnShelf: boolean;
  packages: ShelfPackage[];
}
