export type ValidationTarget = {
  id: string;
  name: string;
  relativePath: string;
  selector: string;
  expectedText: string;
  regionCode: string;
};

export const validationTargets: ValidationTarget[] = [
  {
    id: "farnell-erjpc-banner",
    name: "Farnell UK · Panasonic ERJPC merchandising banner",
    relativePath: "/c/passive-components/resistors-fixed-value",
    selector: '.jumbotron [data-testid="content.merchandisingBanner.container__button"]',
    expectedText: "High Precision Thick Film Chip Resistors (Super high precision type) ERJPC type",
    regionCode: "EMEA_en_GB",
  },
];
