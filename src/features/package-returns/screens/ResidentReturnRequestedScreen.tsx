import { useEffect } from "react";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { ReturnRequestedConfirm } from "@/features/package-returns/components/ReturnRequestedConfirm";
import type { ResidentStackParamList } from "@/app/navigation/types";
import { deleteTemporaryUploadFile } from "@/shared/utils/compressImageForUpload";

type Props = NativeStackScreenProps<ResidentStackParamList, "ReturnRequested">;

export function ResidentReturnRequestedScreen({ navigation, route }: Props) {
  const {
    packageLabel,
    reasonLabel,
    note,
    pickupWindowLabel,
    photoUris,
    temporaryPhotoUris,
    photoUploadError,
  } = route.params;

  useEffect(() => {
    const temps = temporaryPhotoUris ?? [];
    if (!temps.length) return undefined;
    return () => {
      void Promise.all(temps.map((uri) => deleteTemporaryUploadFile(uri, true)));
    };
  }, [temporaryPhotoUris]);

  return (
    <ReturnRequestedConfirm
      packageLabel={packageLabel}
      reasonLabel={reasonLabel}
      note={note}
      pickupWindowLabel={pickupWindowLabel}
      photoUris={photoUris}
      photoUploadError={photoUploadError}
      onBack={() => navigation.navigate("History")}
    />
  );
}
