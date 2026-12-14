// Full runs execute ~30 jsdom files in parallel; first renders of the big forms (JSON Forms, RJSF) can take
// seconds under that load. Longer async-util and test timeouts keep findBy*/waitFor from flaking.
import { configure } from '@testing-library/react'

configure({ asyncUtilTimeout: 10000 })
