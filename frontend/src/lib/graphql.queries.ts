// The operations the UI uses, mirroring the 8 REST calls in api.rest.ts against adapter_graphql.py.
export const FORMS = `
  query Forms {
    forms { forms clients }
  }`

export const SPEC = `
  query Spec($form: String!, $client: String!, $showHidden: Boolean!) {
    spec(form: $form, client: $client, showHidden: $showHidden) { schema uischema rjsf version }
  }`

export const CODE_SCHEMA = `
  query CodeSchema($form: String!) {
    codeSchema(form: $form)
  }`

export const TYPES = `
  query Types {
    types { id python json kind defaultWidget widgets overlay status note }
  }`

export const FIELDS = `
  query Fields($form: String!) {
    fields(form: $form) {
      name type title required status widgets defaultWidget overlay limits choices note path parent branch
    }
  }`

export const OVERLAY = `
  query Overlay($client: String!, $form: String!) {
    overlay(client: $client, form: $form) {
      fields { name label help placeholder widget hidden span required choices min max }
      order
      layout { columns fields }
      rules { when { field op value } show require }
    }
  }`

export const VALIDATE = `
  mutation Validate($form: String!, $client: String!, $values: JSON!) {
    validate(form: $form, client: $client, values: $values) { path message }
  }`

export const SAVE_OVERLAY = `
  mutation SaveOverlay($client: String!, $form: String!, $overlay: OverlayInput!) {
    saveOverlay(client: $client, form: $form, overlay: $overlay) { version errors }
  }`
