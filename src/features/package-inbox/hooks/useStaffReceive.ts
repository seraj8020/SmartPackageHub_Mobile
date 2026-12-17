import { useCallback, useEffect, useRef, useState } from "react";
import { useIsFocused } from "@react-navigation/native";
import {
  dispatchPackage,
  getSocietyPackages,
  type HubPackage,
} from "@/shared/services/packageApi";
import {
  staffArrivalThumbUrl,
  warmArrivalThumbs,
} from "@/features/package-inbox/services/arrivalPhotoHeaders";
import {
  STAFF_PACKAGES_CACHE_TTL_MS,
  getCachedStaffPackages,
  isStaffPackagesCacheFresh,
  setCachedStaffPackages,
  subscribeToStaffPackages,
  updateCachedStaffPackage,
} from "@/features/package-inbox/services/staffPackageCache";
import { upsertCachedDispatchedPackage } from "@/features/package-handover/services/handoverPackageCache";

export function useStaffReceive(societyId: string) {
  const isFocused = useIsFocused();
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [hubPackages, setHubPackages] = useState<HubPackage[]>(
    () => getCachedStaffPackages(societyId) ?? [],
  );
  const [loadingPackages, setLoadingPackages] = useState(false);
  const [packageLoadError, setPackageLoadError] = useState<string | null>(null);
  const processedReloadRef = useRef(0);

  useEffect(() => subscribeToStaffPackages(societyId, setHubPackages), [societyId]);

  const [reloadPackages, setReloadPackages] = useState(0);
  const wasFocusedRef = useRef(false);
  useEffect(() => {
    if (!isFocused) {
      wasFocusedRef.current = false;
      return;
    }
    let mounted = true;
    // Pull-to-refresh / reload() or newly focusing the Receive/Shelf tab forces network
    // so a package confirmed on Scan is not hidden behind a still-fresh empty cache.
    const justFocused = !wasFocusedRef.current;
    wasFocusedRef.current = true;
    const forced = justFocused || reloadPackages !== processedReloadRef.current;
    processedReloadRef.current = reloadPackages;

    async function prepareThumbs(rows: HubPackage[], waitMs: number) {
      await warmArrivalThumbs(rows.map(staffArrivalThumbUrl), { maxWaitMs: waitMs });
    }

    async function load(force: boolean, showSpinner: boolean) {
      if (!societyId) {
        setHubPackages([]);
        setPackageLoadError("Society session is missing. Sign in again.");
        setLoadingPackages(false);
        return;
      }

      const cachedPackages = getCachedStaffPackages(societyId);
      if (cachedPackages) {
        // Soft focus: short warm so cached rows and thumbs land together.
        if (showSpinner) await prepareThumbs(cachedPackages, 200);
        else void prepareThumbs(cachedPackages, 0);
        if (mounted) setHubPackages(cachedPackages);
      }
      if (!force && isStaffPackagesCacheFresh(societyId)) {
        setPackageLoadError(null);
        setLoadingPackages(false);
        return;
      }

      if (showSpinner && !cachedPackages) setLoadingPackages(true);
      setPackageLoadError(null);
      try {
        const data = await getSocietyPackages(societyId);
        if (!mounted) return;
        // First paint / pull-to-refresh: wait briefly so Image can start with row text.
        await prepareThumbs(data, showSpinner ? 350 : 0);
        if (!mounted) return;
        setCachedStaffPackages(societyId, data);
        setHubPackages(data);
      } catch (err) {
        if (mounted && !cachedPackages) setPackageLoadError(err instanceof Error ? err.message : "Unable to load packages");
      } finally {
        if (mounted) setLoadingPackages(false);
      }
    }

    void load(forced, true);
    // Only poll while Receive/Shelf is focused — avoids background refetch fighting image loads.
    const timer = setInterval(() => void load(true, false), STAFF_PACKAGES_CACHE_TTL_MS);
    return () => { mounted = false; clearInterval(timer); };
  }, [societyId, reloadPackages, isFocused]);

  const reload = useCallback(() => setReloadPackages((value) => value + 1), []);

  const markShelved = useCallback(
    (pkg: HubPackage, shelfCode: string, isColdStorage: boolean) => {
      const shelved: HubPackage = {
        ...pkg,
        status: "Shelved",
        shelfCode,
        isColdStorage,
      };
      updateCachedStaffPackage(societyId, shelved);
      setHubPackages(getCachedStaffPackages(societyId) ?? []);
    },
    [societyId],
  );

  async function dispatch(pkg: HubPackage): Promise<boolean> {
    setLoadingId(pkg.id);
    setErrors((prev) => {
      const next = { ...prev };
      delete next[pkg.id];
      return next;
    });

    try {
      const resp = await dispatchPackage(pkg.id);
      if (!resp.success) {
        throw new Error(resp.message ?? "Package dispatch failed.");
      }
      const dispatched: HubPackage = { ...pkg, status: "Dispatched", deliveredAt: undefined };
      updateCachedStaffPackage(societyId, dispatched);
      // Keep Handover list in sync — otherwise it can miss this package for up to the cache TTL.
      upsertCachedDispatchedPackage(societyId, dispatched);
      setHubPackages(getCachedStaffPackages(societyId) ?? []);
      return true;
    } catch (err) {
      setErrors((prev) => ({
        ...prev,
        [pkg.id]: err instanceof Error ? err.message : "Something went wrong",
      }));
      return false;
    } finally {
      setLoadingId(null);
    }
  }

  return {
    societyId,
    hubPackages,
    loadingPackages,
    packageLoadError,
    loadingId,
    errors,
    dispatch,
    reload,
    markShelved,
  };
}
