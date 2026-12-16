// Open Agent Identity UI (github.com/authsec-ai/open-agent-identity): build,
// push and deploy to authsec-prod-1, where it serves app.authsec.ai and
// *.app.authsec.ai. Place this file at the root of that repository as
// `Jenkinsfile`.
//
//   1. build and push open-agent-identity:<full git sha>
//   2. point deploy/prod-oai at that image, wait for the rollout
//   3. check that https://app.authsec.ai/version reports this commit
//   4. move open-agent-identity:production to the verified image, so that a
//      later `helm upgrade` from the diy chart (which uses :production)
//      keeps it
//   A failed rollout or version check rolls back to the image that was
//   running.
//
// Only the branch in DEPLOY_BRANCH deploys; other branches only build.
//
// Jenkins runs in the same cluster (namespace jenkins) with a docker:dind
// sidecar on the amd64 node: plain `docker build`, no emulation. The agent
// has docker, kubectl, git and curl (no jq, helm or python, so none are used).
//
// Jenkins credentials:
//   docker-creds   username + password for docker-repo-public.authnull.com
//   k3s-config     secret file: the cluster's kubeconfig (k3s-authsec.yaml)
//   apauthnull     GitHub credentials, set on the job's SCM (not used here)
pipeline {
    agent any
    environment {
        REGISTRY       = 'docker-repo-public.authnull.com'
        IMAGE          = 'docker-repo-public.authnull.com/open-agent-identity'
        REGISTRY_CREDS = credentials('docker-creds')
        DOCKER_BUILDKIT = '1'
        NAMESPACE      = 'authsec-prod'
        DEPLOYMENT     = 'prod-oai'
        CONTAINER      = 'prod-oai'
        VERSION_URL    = 'https://app.authsec.ai/version'
        DEPLOY_BRANCH  = 'authsec-staging'
        // Baked into the bundle at build time; the container also serves
        // them at runtime from /config.js (set by the chart).
        VITE_API_URL        = 'https://prod.api.authsec.ai'
        VITE_OAUTH_BASE_URL = 'https://prod.api.authsec.ai'
    }
    triggers {
        githubPush()
    }
    options {
        buildDiscarder logRotator(artifactNumToKeepStr: '10', numToKeepStr: '20')
        disableConcurrentBuilds()
        timeout(time: 30, unit: 'MINUTES')
    }

    stages {
        stage('Prepare') {
            steps {
                script {
                    env.GIT_SHA  = sh(script: 'git rev-parse HEAD', returnStdout: true).trim()
                    env.BUILT_AT = sh(script: 'date -u +%Y-%m-%dT%H:%M:%SZ', returnStdout: true).trim()
                    // Multibranch jobs set BRANCH_NAME; a plain pipeline job sets
                    // GIT_BRANCH to origin/<branch>.
                    env.BRANCH   = (env.BRANCH_NAME ?: env.GIT_BRANCH ?: '').replaceFirst('^origin/', '')
                    env.DEPLOY   = (env.BRANCH == env.DEPLOY_BRANCH) ? 'true' : 'false'
                    echo "Commit ${env.GIT_SHA} on '${env.BRANCH}' -> ${env.IMAGE}:${env.GIT_SHA} (deploy: ${env.DEPLOY})"
                }
                sh 'echo "$REGISTRY_CREDS_PSW" | docker login "$REGISTRY" -u "$REGISTRY_CREDS_USR" --password-stdin'
            }
        }

        // npm install occasionally fails on a reset connection: retry once.
        stage('Build and push') {
            steps {
                retry(2) {
                    sh '''
                        set -e
                        docker build --platform linux/amd64 \
                          --build-arg VITE_API_URL="$VITE_API_URL" \
                          --build-arg VITE_OAUTH_BASE_URL="$VITE_OAUTH_BASE_URL" \
                          --build-arg GIT_COMMIT="$GIT_SHA" \
                          --build-arg GIT_BRANCH="$BRANCH" \
                          --build-arg BUILT_AT="$BUILT_AT" \
                          -t "$IMAGE:$GIT_SHA" .
                    '''
                }
                sh 'docker push "$IMAGE:$GIT_SHA"'
            }
        }

        stage('Deploy and verify') {
            when { environment name: 'DEPLOY', value: 'true' }
            steps {
                withCredentials([file(credentialsId: 'k3s-config', variable: 'KUBECONFIG')]) {
                    sh '''
                        set -e
                        # The image digest that is running now: the rollback target.
                        PREV=$(kubectl -n "$NAMESPACE" get pods -l "app=$DEPLOYMENT" \
                          -o jsonpath="{.items[0].status.containerStatuses[?(@.name==\\"$CONTAINER\\")].imageID}")
                        echo "Running before this deploy: ${PREV:-<none>}"

                        rollback() {
                          if [ -z "$PREV" ]; then
                            echo "No previous digest recorded; roll back by hand: kubectl -n $NAMESPACE rollout undo deploy/$DEPLOYMENT" >&2
                            return
                          fi
                          echo "Rolling back to $PREV" >&2
                          kubectl -n "$NAMESPACE" set image "deploy/$DEPLOYMENT" "$CONTAINER=$PREV"
                          kubectl -n "$NAMESPACE" annotate "deploy/$DEPLOYMENT" --overwrite \
                            kubernetes.io/change-cause="rollback from $GIT_SHA (jenkins #$BUILD_NUMBER)"
                          kubectl -n "$NAMESPACE" rollout status "deploy/$DEPLOYMENT" --timeout=5m || true
                        }

                        kubectl -n "$NAMESPACE" set image "deploy/$DEPLOYMENT" "$CONTAINER=$IMAGE:$GIT_SHA"
                        kubectl -n "$NAMESPACE" annotate "deploy/$DEPLOYMENT" --overwrite \
                          kubernetes.io/change-cause="deploy $GIT_SHA (jenkins #$BUILD_NUMBER)"

                        if ! kubectl -n "$NAMESPACE" rollout status "deploy/$DEPLOYMENT" --timeout=5m; then
                          rollback
                          exit 1
                        fi

                        # Wait up to 2 minutes for the public endpoint to report this
                        # commit (an old pod may answer while it terminates).
                        i=0
                        while :; do
                          got=$(curl -fsS --max-time 10 "$VERSION_URL" 2>/dev/null \
                            | sed -n 's/.*"commit":"\\([0-9a-f]*\\)".*/\\1/p')
                          [ "$got" = "$GIT_SHA" ] && break
                          i=$((i + 1))
                          if [ "$i" -ge 12 ]; then
                            echo "$VERSION_URL reports '${got:-nothing}', expected $GIT_SHA." >&2
                            rollback
                            exit 1
                          fi
                          sleep 10
                        done
                        echo "Verified: $VERSION_URL reports $GIT_SHA"
                    '''
                }
            }
        }

        stage('Promote :production') {
            when { environment name: 'DEPLOY', value: 'true' }
            steps {
                sh '''
                    set -e
                    docker buildx imagetools create --tag "$IMAGE:production" "$IMAGE:$GIT_SHA"
                    echo ":production now points at $GIT_SHA"
                '''
            }
        }
    }
    post {
        always {
            sh '''
                docker rmi "$IMAGE:$GIT_SHA" >/dev/null 2>&1 || true
                docker image prune -f >/dev/null || true
                docker logout "$REGISTRY" || true
            '''
        }
        success {
            script {
                if (env.DEPLOY == 'true') {
                    echo "Deployed ${env.IMAGE}:${env.GIT_SHA} to ${env.NAMESPACE}/${env.DEPLOYMENT}; :production promoted."
                } else {
                    echo "Built and pushed ${env.IMAGE}:${env.GIT_SHA} (branch '${env.BRANCH}' does not deploy)."
                }
            }
        }
        failure {
            echo 'Failed. A failed build deploys nothing; a failed rollout or version check was rolled back.'
        }
    }
}
