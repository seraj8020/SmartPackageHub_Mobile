import { useMemo, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors } from "@/shared/theme/colors";

type Props = {
  label: string;
  value: string;
  options: string[];
  placeholder: string;
  searchPlaceholder: string;
  customPlaceholder: string;
  loadingText: string;
  emptyText: string;
  emptySearchText: string;
  refreshLabel: string;
  closeLabel: string;
  loading?: boolean;
  onChange: (value: string) => void;
  onRefresh?: () => void;
  triggerStyle?: StyleProp<ViewStyle>;
  customInputStyle?: StyleProp<ViewStyle>;
};

export function IntakeOptionDropdown({
  label,
  value,
  options,
  placeholder,
  searchPlaceholder,
  customPlaceholder,
  loadingText,
  emptyText,
  emptySearchText,
  refreshLabel,
  closeLabel,
  loading = false,
  onChange,
  onRefresh,
  triggerStyle,
  customInputStyle,
}: Props) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [customMode, setCustomMode] = useState(false);

  const trimmedValue = value.trim();
  const matchedOption = useMemo(
    () =>
      options.find(
        (item) => item.toLowerCase() === trimmedValue.toLowerCase(),
      ) ?? null,
    [options, trimmedValue],
  );
  const showCustomInput =
    customMode ||
    (trimmedValue.length > 0 && options.length > 0 && !matchedOption);

  const filteredOptions = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return options;
    return options.filter((item) => item.toLowerCase().includes(q));
  }, [options, search]);

  function openPicker() {
    setSearch("");
    setPickerOpen(true);
    if (options.length === 0 && onRefresh) {
      onRefresh();
    }
  }

  function closePicker() {
    setPickerOpen(false);
    setSearch("");
  }

  function selectOption(option: string) {
    setCustomMode(false);
    onChange(option);
    closePicker();
  }

  function selectOther() {
    setCustomMode(true);
    if (matchedOption) {
      onChange("");
    }
    closePicker();
  }

  function clearSelection() {
    setCustomMode(false);
    onChange("");
    closePicker();
  }

  const displayLabel = matchedOption
    ? matchedOption
    : showCustomInput
      ? trimmedValue || "Other (enter manually)"
      : trimmedValue || placeholder;

  const hasSelection = Boolean(matchedOption || trimmedValue || customMode);

  return (
    <>
      <Pressable
        style={[styles.trigger, triggerStyle]}
        onPress={openPicker}
        accessibilityRole="button"
        accessibilityLabel={label}
      >
        <Text
          style={[
            styles.triggerValue,
            !hasSelection && styles.triggerPlaceholder,
          ]}
          numberOfLines={1}
        >
          {displayLabel}
        </Text>
        <Ionicons name="chevron-down" size={16} color={colors.textMuted} />
      </Pressable>

      {showCustomInput ? (
        <TextInput
          value={value}
          onChangeText={onChange}
          autoCapitalize="words"
          autoCorrect={false}
          placeholder={customPlaceholder}
          placeholderTextColor="#9CA3AF"
          style={[styles.customInput, customInputStyle]}
        />
      ) : null}

      <Modal
        visible={pickerOpen}
        transparent
        animationType="fade"
        onRequestClose={closePicker}
      >
        <Pressable style={styles.pickerBackdrop} onPress={closePicker}>
          <Pressable
            style={styles.pickerCard}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={styles.pickerHeader}>
              <Text style={styles.pickerTitle}>{label}</Text>
              <View style={styles.pickerHeaderActions}>
                {onRefresh ? (
                  <Pressable
                    style={styles.pickerIconBtn}
                    onPress={onRefresh}
                    accessibilityRole="button"
                    accessibilityLabel={refreshLabel}
                  >
                    <Ionicons
                      name="refresh"
                      size={16}
                      color={colors.primary}
                    />
                  </Pressable>
                ) : null}
                <Pressable
                  style={styles.pickerIconBtn}
                  onPress={closePicker}
                  accessibilityRole="button"
                  accessibilityLabel={closeLabel}
                >
                  <Ionicons name="close" size={18} color={colors.textMuted} />
                </Pressable>
              </View>
            </View>

            {options.length > 6 ? (
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder={searchPlaceholder}
                placeholderTextColor="#9CA3AF"
                autoCorrect={false}
                style={styles.pickerSearch}
              />
            ) : null}

            <ScrollView
              style={styles.pickerList}
              keyboardShouldPersistTaps="handled"
            >
              {loading && options.length === 0 ? (
                <Text style={styles.pickerHint}>{loadingText}</Text>
              ) : options.length === 0 ? (
                <Text style={styles.pickerHint}>{emptyText}</Text>
              ) : filteredOptions.length === 0 ? (
                <Text style={styles.pickerHint}>{emptySearchText}</Text>
              ) : (
                filteredOptions.map((item) => {
                  const active =
                    matchedOption?.toLowerCase() === item.toLowerCase();
                  return (
                    <Pressable
                      key={item}
                      style={[
                        styles.pickerRow,
                        active && styles.pickerRowSelected,
                      ]}
                      onPress={() => selectOption(item)}
                    >
                      <Text
                        style={[
                          styles.pickerRowText,
                          active && styles.pickerRowTextSelected,
                        ]}
                      >
                        {item}
                      </Text>
                      {active ? (
                        <Ionicons
                          name="checkmark"
                          size={16}
                          color={colors.primary}
                        />
                      ) : null}
                    </Pressable>
                  );
                })
              )}

              <View style={styles.pickerDivider} />

              <Pressable
                style={[
                  styles.pickerRow,
                  showCustomInput && styles.pickerRowSelected,
                ]}
                onPress={selectOther}
              >
                <Text
                  style={[
                    styles.pickerRowText,
                    showCustomInput && styles.pickerRowTextSelected,
                  ]}
                >
                  Other (enter manually)
                </Text>
                {showCustomInput ? (
                  <Ionicons name="checkmark" size={16} color={colors.primary} />
                ) : null}
              </Pressable>

              {hasSelection ? (
                <Pressable style={styles.pickerRow} onPress={clearSelection}>
                  <Text style={styles.pickerClearText}>Clear selection</Text>
                </Pressable>
              ) : null}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  trigger: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  triggerValue: {
    flex: 1,
    fontSize: 14,
    color: colors.text,
    fontWeight: "500",
  },
  triggerPlaceholder: {
    color: "#9CA3AF",
    fontWeight: "400",
  },
  customInput: {
    marginTop: 8,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 14,
    color: colors.text,
  },
  pickerBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.45)",
    justifyContent: "center",
    paddingHorizontal: 20,
  },
  pickerCard: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 12,
    paddingHorizontal: 14,
    maxHeight: "75%",
  },
  pickerHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  pickerTitle: {
    fontSize: 15,
    fontWeight: "800",
    color: colors.text,
  },
  pickerHeaderActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  pickerIconBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.background,
  },
  pickerSearch: {
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    color: colors.text,
    marginBottom: 8,
  },
  pickerList: {
    maxHeight: 320,
  },
  pickerHint: {
    fontSize: 12,
    color: colors.textMuted,
    paddingVertical: 10,
    paddingHorizontal: 4,
  },
  pickerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 11,
    paddingHorizontal: 10,
    borderRadius: 10,
  },
  pickerRowSelected: {
    backgroundColor: colors.primaryMuted,
  },
  pickerRowText: {
    fontSize: 14,
    color: colors.text,
    fontWeight: "500",
  },
  pickerRowTextSelected: {
    color: colors.primary,
    fontWeight: "700",
  },
  pickerDivider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: 6,
  },
  pickerClearText: {
    fontSize: 13,
    color: colors.danger,
    fontWeight: "600",
  },
});
