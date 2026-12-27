import { RewardPolicyFields, type RewardFields } from "../components/RewardPolicyFields";
import {type ChangeEvent, type FormEvent, useEffect, useMemo, useState} from "react";
import {Link, useLocation, useNavigate, useParams} from "react-router-dom";
import {sellerDraftApi, type SellerOwnedCategory} from "../services/sellerCatalogApprovalsApi";
import "../styles/core-admin.css";
import "../styles/seller-admin-catalogue.css";

const CATEGORY_PRODUCT_OPTIONS = ["color","size","material","capacity","style","weight","model"] as const;
type CategoryProductOption = typeof CATEGORY_PRODUCT_OPTIONS[number];
type CategoryParcelSize = "small" | "medium" | "large";
type Mode = "quick" | "general" | "farmer";
interface CategoryFormState extends RewardFields {
  name:string;slug:string;description:string;product_type:string;
  delivery_time_slot:"morning"|"evening"|"both";
  delivery_type:"instant_delivery"|"one_day_delivery";
  catalogue_channel:"standard"|"farmer";
  serial_number:string;sort_order:string;is_active:boolean;
  product_options:CategoryProductOption[];default_parcel_size:CategoryParcelSize;
  category_delivery_fee:string;remove_image:boolean;
}
const blank:CategoryFormState={bonus_eligible:false,bonus_commission_percent:"",bonus_fixed_rupees:"",cp_points:"0",name:"",slug:"",description:"",product_type:"",delivery_time_slot:"both",
  delivery_type:"one_day_delivery",catalogue_channel:"standard",serial_number:"1",sort_order:"0",is_active:true,
  product_options:[],default_parcel_size:"small",category_delivery_fee:"",remove_image:false};
const modeOf=(c:{catalogue_channel?:unknown;delivery_type?:unknown}):Mode=>c.catalogue_channel==="farmer"?"farmer":c.delivery_type==="instant_delivery"?"quick":"general";
const typeFor=(mode:Mode):"instant_delivery"|"one_day_delivery"=>mode==="quick"?"instant_delivery":"one_day_delivery";
const channelFor=(mode:Mode):"farmer"|"standard"=>mode==="farmer"?"farmer":"standard";
const str=(v:unknown)=>String(v??"");
const fromRecord=(c:Record<string,unknown>,mode:Mode):CategoryFormState=>({
  ...blank,bonus_eligible:c.bonus_eligible===true,bonus_commission_percent:c.bonus_commission_percent==null?"":str(c.bonus_commission_percent),
  bonus_fixed_rupees:c.bonus_fixed_rupees==null?"":str(c.bonus_fixed_rupees),cp_points:str(c.cp_points??0),name:str(c.name),slug:str(c.slug),description:str(c.description),product_type:str(c.product_type),
  delivery_time_slot:c.delivery_time_slot==="morning"||c.delivery_time_slot==="evening"?c.delivery_time_slot:"both",
  delivery_type:typeFor(mode),catalogue_channel:channelFor(mode),
  serial_number:str(c.serial_number||1),sort_order:str(c.sort_order||0),is_active:c.is_active!==false,
  product_options:CATEGORY_PRODUCT_OPTIONS.filter(o=>Array.isArray(c.product_options)&&c.product_options.includes(o)),
  default_parcel_size:c.default_parcel_size==="medium"||c.default_parcel_size==="large"?c.default_parcel_size:"small",
  category_delivery_fee:c.category_delivery_fee==null?"":str(c.category_delivery_fee),remove_image:false,
});

/** Same form structure/fields as AdminCategoryFormPage; seller actions are ownership-scoped. */
export function SellerCategoryFormPage(){
  const {categoryId}=useParams();
  const location=useLocation();
  const navigate=useNavigate();
  const query=new URLSearchParams(location.search);
  const draftId=query.get("proposal")||"";
  const requested:Mode=query.get("delivery")==="quick"?"quick":query.get("delivery")==="farmer"?"farmer":"general";
  const isEdit=Boolean(categoryId||draftId);
  const approvedEdit=Boolean(categoryId);
  const [form,setForm]=useState<CategoryFormState>({...blank,delivery_type:typeFor(requested),catalogue_channel:channelFor(requested)});
  const [category,setCategory]=useState<SellerOwnedCategory|null>(null);
  const [csrfToken,setCsrfToken]=useState("");
  const [allowed,setAllowed]=useState<Mode[]>([]);
  const [access,setAccess]=useState(false);
  const [productTypeOptions,setProductTypeOptions]=useState<string[]>([]);
  const [categoryImageMaxMb]=useState(5);
  const [imageFile,setImageFile]=useState<File|null>(null);
  const [objectUrl,setObjectUrl]=useState("");
  const [fileInputKey,setFileInputKey]=useState(0);
  const [loading,setLoading]=useState(true);
  const [submitting,setSubmitting]=useState(false);
  const [error,setError]=useState("");
  const mode:Mode=approvedEdit&&category?modeOf(category):draftId?modeOf(form):requested;
  const catalogueReturn=`/seller/custom-catalogues?delivery=${mode}`;
  useEffect(()=>{
    let live=true;
    setLoading(true);setError("");
    sellerDraftApi.list().then(result=>{
      if(!live)return;
      const permitted=(result.permitted_channels||[]).filter((m):m is Mode=>m==="quick"||m==="general"||m==="farmer");
      setAllowed(permitted);setAccess(result.access);setCsrfToken(result.csrf_token);
      const available=result.custom_catalogue||[];
      setProductTypeOptions(Array.from(new Set(available.map(c=>str(c.product_type)).filter(Boolean))));
      if(draftId){
        const pending=result.proposals.find(p=>p.id===draftId&&p.kind==="category"&&p.status==="pending");
        if(!pending||!permitted.includes(modeOf(pending.data)))throw new Error("This pending category request is not available to your seller account.");
        setForm(fromRecord(pending.data,modeOf(pending.data)));
        if(categoryId){
          const owned=available.find(c=>c.id===categoryId);
          if(!owned||!owned.can_edit)throw new Error("This category is not in your authorized catalogue.");
          setCategory(owned);
        }
      }else if(categoryId){
        const owned=available.find(c=>c.id===categoryId);
        if(!owned||!owned.can_edit||!permitted.includes(modeOf(owned)))throw new Error("This category is not in your authorized catalogue.");
        setCategory(owned);setForm(fromRecord(owned,modeOf(owned)));
      }else{
        if(!permitted.includes(requested))throw new Error("The administrator has not assigned this catalogue to your account.");
        const serials=available.filter(c=>c.is_owned&&modeOf(c)===requested).map(c=>Number(c.serial_number||0)).filter(x=>x>0);
        setForm({...blank,delivery_type:typeFor(requested),catalogue_channel:channelFor(requested),serial_number:String(serials.length?Math.max(...serials)+1:1)});
      }
    }).catch(err=>{if(live)setError(err instanceof Error?err.message:"Unable to load category form.");})
      .finally(()=>{if(live)setLoading(false);});
    return()=>{live=false};
  },[categoryId,draftId,requested]);
  useEffect(()=>()=>{if(objectUrl)URL.revokeObjectURL(objectUrl);},[objectUrl]);
  function selectFile(e:ChangeEvent<HTMLInputElement>){
    const file=e.target.files?.[0]||null;
    if(file && (!file.type.startsWith("image/")||file.size>categoryImageMaxMb*1024*1024)){
      setError(`Choose a PNG, JPG or WEBP image up to ${categoryImageMaxMb} MB.`);return;
    }
    setImageFile(file);setObjectUrl(file?URL.createObjectURL(file):"");
    if(file)setForm(current=>({...current,remove_image:false}));
  }
  function setRemoveImage(checked:boolean){
    setForm(current=>({...current,remove_image:checked}));
    if(checked){setImageFile(null);setObjectUrl("");setFileInputKey(n=>n+1);}
  }
  const previewUrl=useMemo(()=>objectUrl||(form.remove_image?"":str(category?.image_url)),[objectUrl,form.remove_image,category]);
  function toggleProductOption(option:CategoryProductOption,enabled:boolean){
    setForm(current=>({...current,product_options:enabled?CATEGORY_PRODUCT_OPTIONS.filter(v=>v===option||current.product_options.includes(v)):
      current.product_options.filter(v=>v!==option)}));
  }
  async function submit(event:FormEvent){
    event.preventDefault();
    if(submitting||!csrfToken||!access||!allowed.includes(mode))return;
    if(!form.name.trim()||!form.product_type.trim()||!Number.isInteger(Number(form.serial_number))||Number(form.serial_number)<1){
      setError("Enter category name, product type, and serial number of 1 or greater.");return;
    }
    const fee=form.category_delivery_fee.trim();
    if(fee&&!/^(?:\d+)(?:\.\d{1,2})?$/.test(fee)){setError("Delivery fee must be a nonnegative amount with up to two decimals.");return;}
    const data:Record<string,unknown>={remove_image:approvedEdit?form.remove_image:false,name:form.name.trim(),slug:form.slug.trim(),description:form.description,
      product_type:form.product_type.trim(),delivery_time_slot:form.delivery_time_slot,
      delivery_type:typeFor(mode),catalogue_channel:channelFor(mode),
      product_options:form.product_options,default_parcel_size:form.default_parcel_size,
      category_delivery_fee:fee===""?null:Number(fee),bonus_eligible:form.bonus_eligible,
      bonus_commission_percent:form.bonus_commission_percent===""?null:Number(form.bonus_commission_percent),
      bonus_fixed_rupees:form.bonus_fixed_rupees===""?null:Number(form.bonus_fixed_rupees),cp_points:Number(form.cp_points||0),serial_number:Number(form.serial_number),sort_order:Number(form.sort_order||0),
      is_active:approvedEdit?form.is_active:true};
    setSubmitting(true);setError("");
    try{
      const result = draftId ? await sellerDraftApi.edit(draftId,data,csrfToken)
        : categoryId ? await sellerDraftApi.change({kind:"category",operation:"update",category_id:categoryId,data},csrfToken)
        : await sellerDraftApi.create({kind:"category",...data},csrfToken);
      if(imageFile) await sellerDraftApi.upload(result.proposal.id,[imageFile],csrfToken);
      navigate(`/seller/catalog-proposals?delivery=${mode}`,
        {state:{message:"Category submission saved. The existing live category is unchanged until admin approval."}});
    }catch(err){setError(`${err instanceof Error?err.message:"Unable to save category."} Check My Requests before resubmitting if an upload failed.`);}
    finally{setSubmitting(false);}
  }
  const authorized=access && allowed.includes(mode);
  if (loading) {
    return (
      <main className="ca-page seller-admin-catalogue">
        <div className="ca-page-container">
          <div className="ca-loading">
            Loading category form…
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="ca-page seller-admin-catalogue">
      <div className="ca-page-container">
        <section className="ca-form-shell">
          <form
            className="ca-form-card"
            onSubmit={submit}
            encType="multipart/form-data"
          >
            <RewardPolicyFields value={form} onChange={(key,value)=>setForm(current=>({...current,[key]:value}))} />
            <div className="ca-section-heading">
              <div>
                <span className="ca-eyebrow">
                  Dynamic catalogue
                </span>
                <h1>
                  {approvedEdit ? "Edit Category" : draftId ? "Edit Pending Category" : "Submit Category for Approval"}
                </h1>
                {category?.is_shared && <p role="status">Shared admin category: any approved changes will update the global catalogue for all customers and eligible sellers.</p>}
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

            {!authorized && !loading && <div className="ca-alert danger">Admin has not granted permission for this catalogue.</div>}
            {<div className="seller-parity-role-note">Admin approval is required. Once approved, the category becomes live. Existing category changes remain unpublished until accepted.</div>}
            {error && (
              <div className="ca-alert danger">
                {error}
              </div>
            )}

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
                  placeholder="Fresh Fruit Juices"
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
                  ? "Only admin can change the catalogue assignment."
                  : "The category will appear in your assigned catalogue after approval and activation."}</small>
              </label>
              <label>Storefront section
                <select disabled value={form.catalogue_channel}
                  onChange={event => setForm(old => ({...old,
                    catalogue_channel: event.target.value as "standard" | "farmer",
                    delivery_type: event.target.value === "farmer" ? "one_day_delivery" : old.delivery_type}))}>
                  <option value="standard">Quick Commerce / RoverMart</option>
                  <option value="farmer">Farmer Products (expected-date delivery)</option>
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
                disabled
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
                  Change availability immediately from the Seller Catalogue page; it does not require admin approval.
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
                  !authorized ||
                  !csrfToken ||
                  !form.name.trim() ||
                  !form.product_type.trim()
                }
              >
                {submitting
                  ? "Saving…"
                  : approvedEdit
                    ? "Submit Changes for Approval"
                    : draftId ? "Update Pending Request" : "Submit for Admin Approval"}
              </button>
            </div>
          </form>
        </section>
      </div>
    </main>
  );
}

export default SellerCategoryFormPage;
