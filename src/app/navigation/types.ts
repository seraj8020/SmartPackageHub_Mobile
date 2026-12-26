import type { NavigatorScreenParams } from "@react-navigation/native";
import type { HubPackage } from "@/shared/services/packageApi";

export type RootStackParamList = {
  Launch: undefined;
  ResidentLogin: undefined;
  ResidentRegister: undefined;
  StaffLogin: undefined;
  ResidentApp: NavigatorScreenParams<ResidentStackParamList> | undefined;
  StaffApp: undefined;
};

export type ResidentStackParamList = {
  Home: undefined;
  Packages: undefined;
  History: undefined;
  Vacation: undefined;
  Profile: undefined;
  DataRights: undefined;
  Consents: undefined;
  Support: undefined;
  DeliveryPreference: { pkg: HubPackage };
  PackageDetail: { pkg: HubPackage };
  AuthorizeCollector: { pkg: HubPackage };
  ReturnRequest: {
    packageId: string;
    packageLabel: string;
  };
  ReturnRequested: {
    packageLabel: string;
    reasonLabel?: string;
    note?: string;
    pickupWindowLabel?: string;
    /** Local file URIs of photos that uploaded successfully (for confirmation thumbnails). */
    photoUris?: string[];
    /** Subset of photoUris that are temp compress files — deleted when confirmation unmounts. */
    temporaryPhotoUris?: string[];
    photoUploadError?: string;
  };
};

/** @deprecated Use ResidentStackParamList — kept temporarily for any lingering imports. */
export type ResidentTabParamList = {
  Inbox: undefined;
  History: undefined;
  Vacation: undefined;
  Profile: undefined;
};

export type StaffStackParamList = {
  Home: undefined;
  Scan: undefined;
  Inbox: undefined;
  /** Intake shelved + return packages already assigned a shelf. */
  Shelf: { section?: "intake" | "returns" } | undefined;
  /** Resident return queue: receive at hub + assign return shelf (before On shelf). */
  Returns: undefined;
  Map: undefined;
  Route: undefined;
  Hand: undefined;
  Done: undefined;
};

/** @deprecated Use StaffStackParamList */
export type StaffTabParamList = StaffStackParamList;
