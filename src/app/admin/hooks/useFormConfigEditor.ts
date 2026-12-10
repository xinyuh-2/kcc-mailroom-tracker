'use client';

import {
  useCallback,
  useEffect,
  useState,
} from 'react';

import { supabase } from '@/lib/supabase';

import type {
  FormKey,
  FieldType,
  FormConfigurationRow,
  FormSectionRow,
  FormFieldRow,
  FormDropdownOptionRow,
  FormConfigurationHistoryRow,
  PublishConfigurationResult,
} from '@/types/formConfig';

export function useFormConfigEditor() {
  const [forms, setForms] =
    useState<FormConfigurationRow[]>([]);

  const [selectedFormKey, setSelectedFormKey] =
    useState<FormKey>('intake');

  const [selectedForm, setSelectedForm] =
    useState<FormConfigurationRow | null>(null);

  const [sections, setSections] =
    useState<FormSectionRow[]>([]);

  const [fields, setFields] =
    useState<FormFieldRow[]>([]);

  const [options, setOptions] =
    useState<FormDropdownOptionRow[]>([]);

  const [history, setHistory] =
    useState<FormConfigurationHistoryRow[]>([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [error, setError] =
    useState<string | null>(null);

  const [success, setSuccess] =
    useState<string | null>(null);

  // Convert database errors into readable messages.

  function getErrorMessage(err: unknown) {
    if (
      typeof err === 'object' &&
      err !== null &&
      'message' in err
    ) {
      return String(err.message);
    }

    return 'An unexpected error occurred.';
  }

  // Load all forms and the selected form's draft.

  const loadConfiguration = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const { data: formData, error: formError } =
        await supabase
          .from('form_configurations')
          .select('*')
          .order('display_order').order('form_key');

      if (formError) throw formError;

      const allForms =
        (formData ?? []) as FormConfigurationRow[];

      setForms(allForms);

      const currentForm = allForms.find(
        (form) => form.form_key === selectedFormKey
      );

      if (!currentForm) {
        setSelectedForm(null);
        setSections([]);
        setFields([]);
        setOptions([]);
        setHistory([]);
        return;
      }

      const [
        sectionResult,
        fieldResult,
        historyResult,
      ] = await Promise.all([
        supabase
          .from('form_sections')
          .select('*')
          .eq('form_id', currentForm.id)
          .order('display_order'),

        supabase
          .from('form_fields')
          .select('*')
          .eq('form_id', currentForm.id)
          .order('display_order'),

        supabase
          .from('form_configuration_history')
          .select('*')
          .eq('form_id', currentForm.id)
          .order('version', { ascending: false }),
      ]);

      if (sectionResult.error)
        throw sectionResult.error;

      if (fieldResult.error)
        throw fieldResult.error;

      if (historyResult.error)
        throw historyResult.error;

      const currentFields =
        (fieldResult.data ?? []) as FormFieldRow[];

      let currentOptions: FormDropdownOptionRow[] = [];

      if (currentFields.length > 0) {
        const fieldIds = currentFields.map(
          (field) => field.id
        );

        const { data, error: optionError } =
          await supabase
            .from('form_dropdown_options')
            .select('*')
            .in('field_id', fieldIds)
            .order('display_order');

        if (optionError) throw optionError;

        currentOptions =
          (data ?? []) as FormDropdownOptionRow[];
      }

      setSelectedForm(currentForm);

      setSections(
        (sectionResult.data ?? []) as FormSectionRow[]
      );

      setFields(currentFields);
      setOptions(currentOptions);

      setHistory(
        (historyResult.data ?? []) as
          FormConfigurationHistoryRow[]
      );
    } catch (err) {
      setError(getErrorMessage(err));
      setSelectedForm(null);
      setSections([]);
      setFields([]);
      setOptions([]);
      setHistory([]);
    } finally {
      setLoading(false);
    }
  }, [selectedFormKey]);

  useEffect(() => {
    void loadConfiguration();
  }, [loadConfiguration]);

  // Shared mutation handler.

  async function runMutation(
    action: () => Promise<void>,
    successMessage: string
  ) {
    setSaving(true);
    setError(null);
    setSuccess(null);

    try {
      await action();
      await loadConfiguration();
      setSuccess(successMessage);
      return true;
    } catch (err) {
      setError(getErrorMessage(err));
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function createForm(name: string) {
    const label = name.trim();
    if (!label || saving) return false;
    const key = 'custom_' + crypto.randomUUID().replace(/-/g, '');
    const ok = await runMutation(async () => {
      const { error } = await supabase.from('form_configurations').insert({
        form_key: key, form_name: label, enabled: false,
        display_order: Math.max(0, ...forms.map(f => f.display_order ?? 0)) + 10,
      });
      if (error) throw error;
    }, 'Form created as a disabled draft. Add a section and fields before publishing.');
    if (ok) setSelectedFormKey(key);
    return ok;
  }

  async function deleteForm() {
    if (!selectedForm || saving) return false;
    const id = selectedForm.id;
    const ok = await runMutation(async () => {
      const { error } = await supabase.rpc('delete_custom_form', { p_form_id: id });
      if (error) throw error;
    }, 'Form removed from employee navigation.');
    if (ok) setSelectedFormKey('intake');
    return ok;
  }

  // Update general form information.

  async function updateForm(
    changes: Partial<
      Pick<
        FormConfigurationRow,
        'form_name' | 'description' | 'enabled' | 'display_order'
      >
    >
  ) {
    if (!selectedForm) return false;

    return runMutation(async () => {
      const { error } = await supabase
        .from('form_configurations')
        .update({
          ...changes,
          updated_at: new Date().toISOString(),
        })
        .eq('id', selectedForm.id);

      if (error) throw error;
    }, 'Form draft updated.');
  }

async function addSection(
  sectionName: string,
  description?: string
): Promise<boolean> {
  if (!selectedForm) return false;

  const name = sectionName.trim();

  if (!name) return false;

  const sectionKey =
    'custom_' + crypto.randomUUID().replace(/-/g, '');

  const nextOrder =
    Math.max(
      0,
      ...sections.map(
        (section) => section.display_order
      )
    ) + 10;

  return runMutation(async () => {
    const { error } = await supabase
      .from('form_sections')
      .insert({
        form_id: selectedForm.id,
        section_key: sectionKey,
        section_name: name,
        description: description?.trim() || null,
        display_order: nextOrder,
        visible: true,
        is_system: false,
      });

    if (error) throw error;
  }, 'Custom section created successfully.');
}


  // Update a section.

  async function updateSection(
    sectionId: string,
    changes: Partial<
      Pick<
        FormSectionRow,
        | 'section_name'
        | 'description'
        | 'display_order'
        | 'visible'
      >
    >
  ) {
    return runMutation(async () => {
      const { error } = await supabase
        .from('form_sections')
        .update(changes)
        .eq('id', sectionId);

      if (error) throw error;
    }, 'Section updated.');
  }

  // Update a field.

async function addField(
  sectionId: string,
  fieldLabel: string,
  fieldType: FieldType,
  required: boolean = false
): Promise<boolean> {
  if (!selectedForm) return false;

  const label = fieldLabel.trim();

  if (!label || label.length > 100) {
    return false;
  }

  const targetSection = sections.find(
    (section) => section.id === sectionId
  );

  if (!targetSection) return false;

  if (fieldType === 'instructions' || fieldType === 'divider') {
    required = false;
  }

  if (required && !targetSection.visible) {
    return false;
  }

  const fieldKey =
    'custom_' + crypto.randomUUID().replace(/-/g, '');

  const sectionFields = fields.filter(
    (field) => field.section_id === sectionId
  );

  const nextOrder =
    Math.max(
      0,
      ...sectionFields.map(
        (field) => field.display_order
      )
    ) + 10;

  const keyboardType =
    fieldType === 'number'
      ? 'numeric'
      : fieldType === 'decimal'
        ? 'decimal'
      : fieldType === 'email'
        ? 'email'
        : fieldType === 'phone'
          ? 'tel'
          : 'default';

  const validationType =
    fieldType === 'email'
      ? 'email'
      : fieldType === 'phone'
        ? 'phone'
        : 'none';

  return runMutation(async () => {
    const { error } = await supabase
      .from('form_fields')
      .insert({
        form_id: selectedForm.id,
        section_id: sectionId,
        field_key: fieldKey,
        field_label: label,
        field_type: fieldType,
        keyboard_type: keyboardType,
        validation_type: validationType,
        required,
        visible: true,
        is_system: false,
        display_order: nextOrder,
        placeholder: null,
        help_text: null,
        default_value: null,
        settings: {},
      });

    if (error) throw error;
  }, 'Custom field created successfully.');
}

async function deleteField(
  fieldId: string
): Promise<boolean> {
  if (!selectedForm) return false;

  const field = fields.find(
    (item) => item.id === fieldId
  );

  if (!field) {
    return false;
  }

  return runMutation(async () => {
    const { error } = await supabase
      .from('form_fields')
      .delete()
      .eq('id', fieldId)
      .eq('form_id', selectedForm.id)
      .select('id')
      .single();

    if (error) throw error;
  }, 'Field deleted successfully.');
}

async function deleteSection(
  sectionId: string
): Promise<boolean> {
  if (!selectedForm || saving) return false;

  const section = sections.find(
    (item) => item.id === sectionId
  );

  if (!section) return false;

  const fieldCount = fields.filter(
    (field) => field.section_id === sectionId
  ).length;

  const confirmed = window.confirm(
    `Delete "${section.section_name}" and all its ${fieldCount} fields?`
  );

  if (!confirmed) return false;

  return runMutation(async () => {
    const { error } = await supabase
      .from('form_sections')
      .delete()
      .eq('id', sectionId)
      .eq('form_id', selectedForm.id)
      .select('id')
      .single();

    if (error) throw error;
  }, 'Section and its fields deleted successfully.');
}
  async function moveField(fieldId: string, sectionId: string, beforeId?: string) {
    if (!selectedForm || !sections.some(s => s.id === sectionId)) return false;
    const field = fields.find(f => f.id === fieldId);
    if (!field || beforeId === fieldId) return false;
    const ordered = getSectionFields(sectionId).filter(f => f.id !== fieldId);
    const index = beforeId ? ordered.findIndex(f => f.id === beforeId) : ordered.length;
    if (index < 0) return false;
    ordered.splice(index, 0, field);
    return runMutation(async () => {
      for (const [i, item] of ordered.entries()) {
        const order = (i + 1) * 10;
        if (item.section_id === sectionId && item.display_order === order) continue;
        const { error } = await supabase.from('form_fields').update({section_id: sectionId, display_order: order}).eq('id', item.id).eq('form_id', selectedForm.id).select('id').single();
        if (error) throw error;
      }
    }, 'Field moved.');
  }

  async function updateField(
    fieldId: string,
    changes: Partial<
      Pick<
        FormFieldRow,
        | 'field_label'
        | 'placeholder'
        | 'help_text'
        | 'field_type'
        | 'keyboard_type'
        | 'validation_type'
        | 'required'
        | 'visible'
        | 'display_order'
        | 'section_id'
        | 'default_value'
        | 'settings'
      >
    >
  ) {
    return runMutation(async () => {
      const { error } = await supabase
        .from('form_fields')
        .update(changes)
        .eq('id', fieldId);

      if (error) throw error;
    }, 'Field updated.');
  }

  // Add a dropdown option.

  async function addOption(
    fieldId: string,
    label: string,
    value?: string
  ) {
    const cleanLabel = label.trim();
    const cleanValue = (value ?? label).trim();

    if (!cleanLabel || !cleanValue) {
      setError('Option cannot be empty.');
      return false;
    }

    const fieldOptions = options.filter(
      (option) => option.field_id === fieldId
    );

    const nextOrder =
      Math.max(
        0,
        ...fieldOptions.map(
          (option) => option.display_order
        )
      ) + 10;

    return runMutation(async () => {
      const { error } = await supabase
        .from('form_dropdown_options')
        .insert({
          field_id: fieldId,
          option_label: cleanLabel,
          option_value: cleanValue,
          display_order: nextOrder,
          active: true,
        });

      if (error) throw error;
    }, 'Dropdown option added.');
  }

  // Update an existing dropdown option.
  // Keep the permanent option value unchanged.

  async function updateOption(
    optionId: string,
    changes: Partial<
      Pick<
        FormDropdownOptionRow,
        'option_label' | 'display_order' | 'active'
      >
    >
  ) {
    return runMutation(async () => {
      const { error } = await supabase
        .from('form_dropdown_options')
        .update(changes)
        .eq('id', optionId);

      if (error) throw error;
    }, 'Dropdown option updated.');
  }

  // Deactivate rather than permanently delete.

  async function deactivateOption(optionId: string) {
    return updateOption(optionId, {
      active: false,
    });
  }

  async function reactivateOption(optionId: string) {
    return updateOption(optionId, {
      active: true,
    });
  }

async function restoreConfiguration(
  version: number
): Promise<boolean> {
  if (!selectedForm) return false;

  if (!Number.isInteger(version) || version < 1) {
    return false;
  }

  return runMutation(
    async () => {
      const { data, error } = await supabase.rpc(
        'restore_form_configuration',
        {
          p_form_key: selectedForm.form_key,
          p_version: version,
        }
      );

      if (error) throw error;

      if (!data?.success) {
        throw new Error(
          'Unable to restore configuration.'
        );
      }
    },
    `Version ${version} restored to draft successfully.`
  );
}

  // Publish the selected form.

  async function publishConfiguration(
    changeSummary: string
  ) {
    if (!selectedForm) return false;

    return runMutation(async () => {
      const { data, error } = await supabase.rpc(
        'publish_form_configuration',
        {
          p_form_key: selectedForm.form_key,
          p_change_summary:
            changeSummary.trim() || null,
        }
      );

      if (error) throw error;

      const result =
        data as PublishConfigurationResult | null;

      if (!result?.success) {
        throw new Error(
          'Configuration could not be published.'
        );
      }
    }, 'Configuration published successfully.');
  }

  // Helper functions for the editor components.

  function getSectionFields(sectionId: string) {
    return fields
      .filter(
        (field) => field.section_id === sectionId
      )
      .sort(
        (a, b) =>
          a.display_order - b.display_order
      );
  }

  function getFieldOptions(fieldId: string) {
    return options
      .filter(
        (option) => option.field_id === fieldId
      )
      .sort(
        (a, b) =>
          a.display_order - b.display_order
      );
  }

  function clearMessages() {
    setError(null);
    setSuccess(null);
  }

  return {
    forms,
    selectedFormKey,
    setSelectedFormKey,
    selectedForm,

    sections,
    fields,
    options,
    history,

    loading,
    saving,
    error,
    success,

    refresh: loadConfiguration,
    clearMessages,

    createForm,
    deleteForm,
    updateForm,
    addSection,
    addField,
    updateSection,
    deleteSection,
    moveField,
    updateField,
    deleteField,

    addOption,
    updateOption,
    deactivateOption,
    reactivateOption,

    publishConfiguration,
    restoreConfiguration,

    getSectionFields,
    getFieldOptions,
  };
}
