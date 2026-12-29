export type CoffeeShop = {
  id: string;
  name: string;
  shiftHours: readonly [string, string, string];
};

// Staff start before service. These are working hours for every location.
const shiftHours = ["07:30", "15:00", "23:00"] as const;

export const coffeeShops: CoffeeShop[] = [
  {
    id: "malaguseynova",
    name: "ST-1",
    shiftHours,
  },
  {
    id: "gagarina",
    name: "ST-2",
    shiftHours,
  },
  {
    id: "tsadasa",
    name: "ST-3",
    shiftHours,
  },
  {
    id: "shamilya",
    name: "ST-4",
    shiftHours,
  },
];
