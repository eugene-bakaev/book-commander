# Design Spec: Reusable Combobox Component

This spec outlines the design and implementation of a reusable `<Combobox>` component using `@base-ui/react/combobox` and its integration into the booking add/edit modal for procedures and customer selection.

## 1. Goal Description

Provide a search/filter capability (typeahead/combobox) for select fields (like procedures and customers) on the booking dialog when the number of options is large (> 5). When the number of options is 5 or fewer, the component degrades to a native `<select>` element for optimal performance, mobile compatibility, and user experience.

## 2. Requirements & UX Behavior

- **Threshold check**: If `options.length <= 5`, render a native styled HTML `<select>` component.
- **Searchable mode**: If `options.length > 5`, render the custom Base UI Combobox:
  - Input field displays the active option's label.
  - Clicking or focusing the input opens the popup containing the option list.
  - Typing in the input filters the visible options in real-time (case-insensitive substring match).
  - Pressing `ArrowDown`/`ArrowUp` navigates through options, and `Enter` selects.
  - Clicking outside or pressing `Escape` closes the list.
- **Form submission**: Keep native form submission (React Server Actions) working seamlessly by rendering a hidden input containing the selected value (`name={name} value={value}`).

## 3. Proposed Changes

### Reusable UI Component
File: [src/components/ui/combobox.tsx](file:///Users/eugenebakaev/Development/book-commander/src/components/ui/combobox.tsx) [NEW]

- Create a generic `Combobox` component wrapping `@base-ui/react/combobox`.
- Implement `options` filtering using React `useMemo` matched against input value.
- Style with tailwind classes to match the existing theme (rounded corners, shadow, hover/highlight states).

### Booking Dialog Integration
File: [src/components/BookingDialog.tsx](file:///Users/eugenebakaev/Development/book-commander/src/components/BookingDialog.tsx) [MODIFY]

- Control `customerId` state in React:
  ```tsx
  const [selectedCustomerId, setSelectedCustomerId] = useState(
    booking?.customer.id ?? prefillCustomerId ?? ""
  );
  ```
- Replace customer selection `<select>` with `<Combobox>` and a hidden `<input type="hidden" name="customerId" value={selectedCustomerId} />`.
- Replace procedure selection `<select>` within the repeater loop with `<Combobox>` and a hidden `<input type="hidden" name="procedureIds" value={row.procedureId} />`.

## 4. Verification Plan

### Manual Verification
1. Open the "Add Booking" dialog.
2. Verify customer selection:
   - If customers count <= 5, it should be a native select.
   - If customers count > 5, it should be a searchable combobox.
3. Verify procedure selection:
   - Add/remove rows.
   - Test typing to filter procedures.
   - Select using keyboard (arrows, Enter) and mouse.
4. Save the booking and verify the Server Action is called with the correct `customerId` and `procedureIds`.
