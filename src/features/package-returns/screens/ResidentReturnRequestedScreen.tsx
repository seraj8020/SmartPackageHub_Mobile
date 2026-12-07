import { useEffect } from "react";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { ReturnRequestedConfirm } from "@/features/package-returns/components/ReturnRequestedConfirm";
import type { ResidentStackParamList } from "@/app/navigation/types";
import { deleteTemporaryUploadFile } from "@/shared/utils/compressImageForUpload";

type Props = NativeStackScreenProps<ResidentStackParamList, "ReturnRequested">;

export function ResidentReturnRequestedScreen({ navigation, route }: Props) {
  const { temporaryPhotoUris } = route.params;

  useEffect(() => {
    const temps = temporaryPhotoUris ?? [];
    if (!temps.length) return undefined;
    return () => {
      void Promise.all(temps.map((uri) => deleteTemporaryUploadFile(uri, true)));
    };
  }, [temporaryPhotoUris]);

  return <ReturnRequestedConfirm onBack={() => navigation.navigate("History")} />;
}
