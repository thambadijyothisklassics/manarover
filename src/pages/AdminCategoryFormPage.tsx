import { RewardPolicyFields, type RewardFields } from "../components/RewardPolicyFields";
import {
  type ChangeEvent,
  type FormEvent,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  Link,
  useLocation,
  useNavigate,
  useParams,
} from "react-router-dom";

import {
  createAdminCategory,
  isCoreAuthenticationError,
  isCoreCsrfError,
  loadAdminCatalog,
  loadAdminCategory,
  updateAdminCategory,
  CATEGORY_PRODUCT_OPTIONS,
  type CategoryProductOption,
  type CategoryParcelSize,
  type CatalogCategory,
} from "../services/coreCommerceApi";
import "../styles/core-admin.css";

interface CategoryFormState extends RewardFields {
  name: string;
  slug: string;
  description: string;
  product_type: string;
  delivery_time_slot: "morning" | "evening" | "both";
  delivery_type: "instant_delivery" | "one_day_delivery";
  catalogue_channel: "standard" | "farmer";
  serial_number: string;
  sort_order: string;
  is_active: boolean;
  product_options: CategoryProductOption[];
  default_parcel_size: CategoryParcelSize;
  category_delivery_fee: string;
  remove_image: boolean;
}

const emptyForm: CategoryFormState = {
  bonus_eligible: false, bonus_commission_percent: "", bonus_fixed_rupees: "", cp_points: "0",
  name: "",
  slug: "",
  description: "",
  product_type: "",
  delivery_time_slot: "both",
  delivery_type: "one_day_delivery",
  catalogue_channel: "standard",
  serial_number: "1",
  sort_order: "0",
  is_active: true,
  product_options: [],
  default_parcel_size: "small",
  category_delivery_fee: "",
  remove_image: false,
};

function nextCategorySerial(
  categories: CatalogCategory[] = [],
  deliveryType: "instant_delivery" | "one_day_delivery" = "one_day_delivery",
  channel: "standard" | "farmer" = "standard",
): number {
  const serials = categories
    .filter((category) => (category.delivery_type || "one_day_delivery") === deliveryType &&
      (category.catalogue_channel === "farmer" ? "farmer" : "standard") === channel)
    .map((category) => Number(category.serial_number || 0))
    .filter((value) => Number.isFinite(value) && value > 0);

  return serials.length ? Math.max(...serials) + 1 : 1;
}

export function AdminCategoryFormPage() {
  const { categoryId } = useParams();
  const isEdit = Boolean(categoryId);
  const navigate = useNavigate();
  const location = useLocation();
  const isFarmer = new URLSearchParams(location.search).get("delivery") === "farmer";
  const requestedDelivery = new URLSearchParams(location.search).get("delivery") === "quick"
    ? "instant_delivery" : "one_day_delivery";

  const [category, setCategory] =
    useState<CatalogCategory | null>(null);
  const [form, setForm] =
    useState<CategoryFormState>(() => ({ ...emptyForm, delivery_type: requestedDelivery, catalogue_channel: isFarmer ? "farmer" : "standard" }));
  const selectedDelivery = form.catalogue_channel === "farmer" ? "farmer" : form.delivery_type === "instant_delivery" ? "quick" : "general";
  // Seller context is navigation-only; the existing update API remains admin-only.
  const sellerContextId = isEdit ? new URLSearchParams(location.search).get("sellerId") : null;
  const catalogueReturn = sellerContextId
    ? `/admin/seller-catalog-approvals/sellers/${encodeURIComponent(sellerContextId)}?delivery=${selectedDelivery}`
    : `/admin/catalog?delivery=${selectedDelivery}`;
  const [csrfToken, setCsrfToken] =
    useState("");
  const [productTypeOptions, setProductTypeOptions] =
    useState<string[]>([]);
  const [categoryImageMaxMb, setCategoryImageMaxMb] =
    useState(5);
  const [imageFile, setImageFile] =
    useState<File | null>(null);
  const [objectUrl, setObjectUrl] =
    useState("");
  const [fileInputKey, setFileInputKey] =
    useState(0);
  const [loading, setLoading] =
    useState(true);
  const [submitting, setSubmitting] =
    useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError("");

      try {
        if (categoryId) {
          const response =
            await loadAdminCategory(categoryId);

          if (cancelled) return;

          const loadedCategory =
            response.category as CatalogCategory;

          setCategory(loadedCategory);
          setCsrfToken(
            String(response.csrf_token || ""),
          );
          setProductTypeOptions(
            Array.isArray(response.product_type_options)
              ? response.product_type_options
                  .map((value: unknown) =>
                    String(value || "").trim(),
                  )
                  .filter(Boolean)
              : [],
          );
          setCategoryImageMaxMb(
            Math.max(
              1,
              Number(
                response.category_image_max_mb ||
                  response.item_image_max_mb ||
                  5,
              ) || 5,
            ),
          );

          const serialNumber =
            Number(loadedCategory.serial_number || 0) > 0
              ? Number(loadedCategory.serial_number)
              : Math.max(
                  1,
                  Number(loadedCategory.sort_order || 0) + 1,
                );

          setForm({
            bonus_eligible: Boolean(loadedCategory.bonus_eligible),
            bonus_commission_percent: loadedCategory.bonus_commission_percent==null?"":String(loadedCategory.bonus_commission_percent),
            bonus_fixed_rupees: loadedCategory.bonus_fixed_rupees==null?"":String(loadedCategory.bonus_fixed_rupees),
            cp_points: String(loadedCategory.cp_points??0),
            name: loadedCategory.name || "",
            slug: loadedCategory.slug || "",
            description:
              loadedCategory.description || "",
            product_type:
              loadedCategory.product_type || "",
            delivery_time_slot:
              (loadedCategory.delivery_time_slot as
                | "morning"
                | "evening"
                | "both") || "both",
            catalogue_channel: loadedCategory.catalogue_channel === "farmer" ? "farmer" : "standard",
            delivery_type:
              (loadedCategory.delivery_type as
                | "instant_delivery"
                | "one_day_delivery") ||
              "one_day_delivery",
            serial_number: String(serialNumber),
            sort_order: String(
              loadedCategory.sort_order || 0,
            ),
            is_active:
              loadedCategory.is_active !== false,
            product_options: CATEGORY_PRODUCT_OPTIONS.filter((option) =>
              (loadedCategory.product_options || []).includes(option),
            ),
            default_parcel_size:
              loadedCategory.default_parcel_size === "medium" ||
              loadedCategory.default_parcel_size === "large"
                ? loadedCategory.default_parcel_size
                : "small",
            category_delivery_fee:
              loadedCategory.category_delivery_fee == null
                ? ""
                : String(loadedCategory.category_delivery_fee),
            remove_image: false,
          });
        } else {
          const response =
            await loadAdminCatalog();

          if (cancelled) return;

          const categories =
            (response.categories || []) as CatalogCategory[];

          setCsrfToken(
            String(response.csrf_token || ""),
          );
          setProductTypeOptions(
            Array.isArray(response.product_type_options)
              ? response.product_type_options
                  .map((value: unknown) =>
                    String(value || "").trim(),
                  )
                  .filter(Boolean)
              : [],
          );
          setCategoryImageMaxMb(
            Math.max(
              1,
              Number(
                response.category_image_max_mb ||
                  response.item_image_max_mb ||
                  5,
              ) || 5,
            ),
          );
          setForm((current) => ({
            ...current,
            delivery_type: requestedDelivery,
            catalogue_channel: isFarmer ? "farmer" : "standard",
            serial_number: String(
              nextCategorySerial(categories, requestedDelivery, isFarmer ? "farmer" : "standard"),
            ),
          }));
        }
      } catch (requestError) {
        if (
          isCoreAuthenticationError(
            requestError,
          )
        ) {
          navigate(
            `/react/login?next=${encodeURIComponent(
              location.pathname,
            )}`,
            { replace: true },
          );
          return;
        }

        if (!cancelled) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : "Unable to load the category form.",
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void load();

    return () => {
      cancelled = true;
    };
  }, [
    categoryId,
    location.pathname,
    requestedDelivery,
    navigate,
  ]);

  useEffect(() => {
    return () => {
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [objectUrl]);

  function selectFile(
    event: ChangeEvent<HTMLInputElement>,
  ) {
    const file =
      event.target.files?.[0] || null;

    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
      setObjectUrl("");
    }

    setImageFile(file);

    if (file) {
      setObjectUrl(
        URL.createObjectURL(file),
      );
      setForm((current) => ({
        ...current,
        remove_image: false,
      }));
    }
  }

  function setRemoveImage(checked: boolean) {
    if (checked) {
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }

      setObjectUrl("");
      setImageFile(null);
      setFileInputKey((value) => value + 1);
    }

    setForm((current) => ({
      ...current,
      remove_image: checked,
    }));
  }

  const previewUrl = useMemo(() => {
    if (objectUrl) return objectUrl;
    if (form.remove_image) return "";
    return category?.image_url || "";
  }, [
    category?.image_url,
    form.remove_image,
    objectUrl,
  ]);

  function toggleProductOption(option: CategoryProductOption, enabled: boolean) {
    setForm((current) => ({
      ...current,
      product_options: enabled
        ? CATEGORY_PRODUCT_OPTIONS.filter((choice) =>
            choice === option || current.product_options.includes(choice),
          )
        : current.product_options.filter((choice) => choice !== option),
    }));
  }

  async function submit(
    event: FormEvent,
  ) {
    event.preventDefault();

    const serialNumber =
      Number(form.serial_number);

    if (
      !csrfToken ||
      !form.name.trim() ||
      !form.product_type.trim() ||
      !Number.isInteger(serialNumber) ||
      serialNumber < 1
    ) {
      setError(
        "Enter a category name, product type, and serial number of 1 or greater.",
      );
      return;
    }

    const deliveryFee = form.category_delivery_fee.trim();
    if (
      deliveryFee !== "" &&
      (!/^(?:\d+)(?:\.\d{1,2})?$/.test(deliveryFee) ||
        !Number.isFinite(Number(deliveryFee)) ||
        Number(deliveryFee) > 9999999.99)
    ) {
      setError("Enter a valid non-negative category delivery fee (up to two decimal places), or leave it blank to inherit.");
      return;
    }

    setSubmitting(true);
    setError("");

    const payload = new FormData();

    payload.set("bonus_eligible", String(form.bonus_eligible));
    payload.set("bonus_commission_percent",form.bonus_commission_percent);
    payload.set("bonus_fixed_rupees",form.bonus_fixed_rupees);
    payload.set("cp_points",form.cp_points);
    payload.set("name", form.name.trim());
    payload.set("slug", form.slug.trim());
    payload.set(
      "description",
      form.description.trim(),
    );
    payload.set(
      "product_type",
      form.product_type.trim(),
    );
    payload.set(
      "delivery_time_slot",
      form.delivery_time_slot,
    );
    payload.set(
      "delivery_type",
      form.delivery_type,
    );
    payload.set("catalogue_channel", form.catalogue_channel);
    payload.set("product_options", JSON.stringify(form.product_options));
    payload.set("default_parcel_size", form.default_parcel_size);
    // Empty string is intentional: it clears a previous override on edit.
    payload.set("category_delivery_fee", deliveryFee);
    payload.set(
      "serial_number",
      String(serialNumber),
    );
    // Retain the legacy fallback order without using it as the primary order.
    payload.set(
      "sort_order",
      form.sort_order || "0",
    );
    payload.set(
      "is_active",
      String(form.is_active),
    );
    payload.set(
      "remove_image",
      String(form.remove_image),
    );

    // image_url is intentionally omitted when editing. A blank replacement
    // must never clear the currently stored category image.
    if (imageFile) {
      payload.set("image_file", imageFile);
    }

    try {
      if (categoryId) {
        await updateAdminCategory(
          categoryId,
          csrfToken,
          payload,
        );
      } else {
        await createAdminCategory(
          csrfToken,
          payload,
        );
      }

      window.dispatchEvent(
        new Event("admin-dashboard-updated"),
      );
      navigate(catalogueReturn, {
        state: {
          message: isEdit
            ? "Category updated successfully."
            : "Category created successfully.",
        },
      });
    } catch (requestError) {
      if (isCoreCsrfError(requestError)) {
        window.location.reload();
        return;
      }

      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to save the category.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <main className="ca-page">
        <div className="ca-page-container">
          <div className="ca-loading">
            Loading category form…
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="ca-page">
      <div className="ca-page-container">
        <section className="ca-form-shell">
          <form
            className="ca-form-card"
            onSubmit={submit}
            encType="multipart/form-data"
          >
            <div className="ca-section-heading">
              <div>
                <span className="ca-eyebrow">
                  Dynamic catalogue
                </span>
                <h1>
                  {isEdit
                    ? "Edit Category"
                    : "Create Category"}
                </h1>
                <p>
                  Group products, upload the category
                  image and control storefront order
                  using the serial number.
                </p>
              </div>

              <Link
                className="ca-button secondary small"
                to={catalogueReturn}
              >
                Cancel
              </Link>
            </div>

            {sellerContextId && <div className="ca-alert warning" role="note">
              Editing a published seller catalogue as administrator. Saving updates the live category directly.
              Check any pending seller proposals first: approving an older draft later may overwrite these changes.
            </div>}

            {error && (
              <div className="ca-alert danger">
                {error}
              </div>
            )}

            <RewardPolicyFields value={form} onChange={(key,value)=>setForm(current=>({...current,[key]:value}))} />
            <fieldset className="ca-category-options">
              <legend>Product options for this category (check all that apply)</legend>
              <p className="ca-category-options-hint">
                Example: Clothing → Size + Color. Electronics → Color + Capacity + Model.
                Every product in this category can use these fields for its priced stock variations.
              </p>
              <div className="ca-category-options-grid">
                {CATEGORY_PRODUCT_OPTIONS.map((option) => (
                  <label className="ca-category-option" key={option}>
                    <input
                      type="checkbox"
                      checked={form.product_options.includes(option)}
                      onChange={(event) => toggleProductOption(option, event.target.checked)}
                    />
                    <span>{option[0].toUpperCase() + option.slice(1)}</span>
                  </label>
                ))}
              </div>
              <div className="ca-two-column ca-parcel-settings">
                <label>
                  Default delivery parcel size
                  <select
                    value={form.default_parcel_size}
                    onChange={(event) => setForm((current) => ({
                      ...current,
                      default_parcel_size: event.target.value as CategoryParcelSize,
                    }))}
                  >
                    <option value="small">Small parcel</option>
                    <option value="medium">Medium parcel</option>
                    <option value="large">Large / bulky parcel</option>
                  </select>
                </label>
                <label>
                  Category-specific delivery fee (₹, optional)
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    max="9999999.99"
                    step="0.01"
                    value={form.category_delivery_fee}
                    onChange={(event) => setForm((current) => ({
                      ...current,
                      category_delivery_fee: event.target.value,
                    }))}
                    placeholder="Inherit store-wide parcel fee"
                  />
                  <small>Blank = inherit the parcel-size fee. 0 = free category handling.</small>
                </label>
              </div>
            </fieldset>

            <div className="ca-two-column">
              <label>
                Category name
                <input
                  type="text"
                  maxLength={100}
                  value={form.name}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      name: event.target.value,
                    }))
                  }
                  placeholder="Fresh Vegetables"
                  required
                />
              </label>

              <label>
                Serial number
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={form.serial_number}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      serial_number:
                        event.target.value,
                    }))
                  }
                  required
                />
                <small>
                  Public order: 1 appears before 2,
                  2 before 3, and so on.
                </small>
              </label>
            </div>

            <div className="ca-two-column">
              <label>
                URL slug
                <input
                  type="text"
                  maxLength={120}
                  value={form.slug}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      slug: event.target.value,
                    }))
                  }
                  placeholder="fresh-fruit-juices"
                />
                <small>
                  Leave blank to generate it
                  automatically from the name.
                </small>
              </label>

              <label>
                Product type
                <input
                  type="text"
                  list="catalog-product-type-options"
                  maxLength={100}
                  value={form.product_type}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      product_type:
                        event.target.value,
                    }))
                  }
                  placeholder="Fruits"
                  required
                />
                <datalist id="catalog-product-type-options">
                  {productTypeOptions.map((value) => (
                    <option
                      value={value}
                      key={value}
                    />
                  ))}
                </datalist>
                <small>
                  You can select an existing type or
                  enter a new one.
                </small>
              </label>
            </div>

            <div className="ca-two-column">
              <label>
                Delivery time
                <select
                  value={form.delivery_time_slot}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      delivery_time_slot:
                        event.target.value as
                          | "morning"
                          | "evening"
                          | "both",
                    }))
                  }
                >
                  <option value="both">
                    Morning &amp; Evening
                  </option>
                  <option value="morning">
                    Morning
                  </option>
                  <option value="evening">
                    Evening
                  </option>
                </select>
              </label>

              <label>
                Delivery catalogue
                <select
                  value={form.delivery_type}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      delivery_type:
                        event.target.value as
                          | "instant_delivery"
                          | "one_day_delivery",
                    }))
                  }
                >
                  <option value="one_day_delivery">
                    General Delivery
                  </option>
                  <option value="instant_delivery" disabled={form.catalogue_channel === "farmer"}>
                    Quick Delivery
                  </option>
                </select>
                <small>{isEdit
                  ? "Changing this will move the category and its items to the other delivery tab."
                  : "This category and every item added to it will appear in the selected delivery tab."}</small>
              </label>
              <label>Storefront section
                <select value={form.catalogue_channel}
                  onChange={event => setForm(old => ({...old,
                    catalogue_channel: event.target.value as "standard" | "farmer",
                    delivery_type: event.target.value === "farmer" ? "one_day_delivery" : old.delivery_type}))}>
                  <option value="standard">Quick / RoverMart</option>
                  <option value="farmer">Farm Direct (expected-date delivery)</option>
                </select>
              </label>
            </div>

            <label>
              Description
              <textarea
                rows={4}
                maxLength={1000}
                value={form.description}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    description:
                      event.target.value,
                  }))
                }
                placeholder="Describe this category..."
              />
            </label>

            <section className="ca-image-editor">
              <div>
                <h2>Category image</h2>
                <p>
                  Upload PNG, JPG, JPEG or WEBP.
                  Existing images remain unchanged
                  unless you upload a replacement or
                  explicitly remove them.
                </p>
              </div>

              <div className="ca-image-grid">
                <div className="ca-image-preview">
                  {previewUrl ? (
                    <img
                      src={previewUrl}
                      alt="Category preview"
                    />
                  ) : (
                    <div>
                      <strong>
                        No category image selected
                      </strong>
                      <span>
                        PNG, JPG, JPEG or WEBP
                      </span>
                    </div>
                  )}
                </div>

                <div className="ca-image-inputs">
                  <label>
                    Upload category image
                    <input
                      key={fileInputKey}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
                      onChange={selectFile}
                    />
                    <small>
                      Maximum {categoryImageMaxMb} MB.
                      A new upload replaces the saved
                      category image.
                    </small>
                  </label>

                  {isEdit &&
                    Boolean(category?.image_url) && (
                      <label className="ca-checkbox-card">
                        <input
                          type="checkbox"
                          checked={form.remove_image}
                          onChange={(event) =>
                            setRemoveImage(
                              event.target.checked,
                            )
                          }
                        />
                        <span>
                          <strong>
                            Remove current image
                          </strong>
                          <small>
                            Enable only when you
                            intentionally want no
                            category image.
                          </small>
                        </span>
                      </label>
                    )}
                </div>
              </div>
            </section>

            <label className="ca-checkbox-card">
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    is_active:
                      event.target.checked,
                  }))
                }
              />
              <span>
                <strong>Active category</strong>
                <small>
                  Inactive categories are hidden from
                  the public catalogue.
                </small>
              </span>
            </label>

            <div className="ca-actions end">
              <Link
                className="ca-button secondary"
                to={catalogueReturn}
              >
                Cancel
              </Link>
              <button
                className="ca-button primary"
                type="submit"
                disabled={
                  submitting ||
                  !csrfToken ||
                  !form.name.trim() ||
                  !form.product_type.trim()
                }
              >
                {submitting
                  ? "Saving…"
                  : isEdit
                    ? "Save Changes"
                    : "Create Category"}
              </button>
            </div>
          </form>
        </section>
      </div>
    </main>
  );
}

export default AdminCategoryFormPage;
