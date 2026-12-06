# Turning on comments

Comments and reactions on posts and notes use [giscus](https://giscus.app),
which stores each page's thread as a GitHub Discussion in this repo. Readers
sign in with GitHub to comment. Nothing shows until step 3 is done.

1. **Enable Discussions**: on GitHub, open the repo's Settings, then General,
   then Features, and tick **Discussions**.
2. **Install the giscus app** on this repo only:
   https://github.com/apps/giscus
3. **Get the category id**: go to https://giscus.app, enter
   `jeffoodchain/foodchain.dev`, choose the **Announcements** category, and copy
   the value of `data-category-id` from the generated script.
   Paste it into `COMMENTS.categoryId` near the top of `build.js`.

The repo id (`R_kgDOQ1iKFw`) is already filled in. After the next deploy,
every post and every note page gets a Comments section with reactions, and
notes get a "Reply" link.
